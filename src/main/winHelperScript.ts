/**
 * The PowerShell side of printing on Windows: reads one base64 JSON request per line, answers
 * with one base64 JSON line. It runs in Windows PowerShell 5.1, which ships with Windows and can
 * call the Windows PDF renderer and image decoders (PowerShell 7 can't).
 */
export const WIN_HELPER_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.ComponentModel;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class LabelPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct DOC_INFO_1 { public string pDocName; public string pOutputFile; public string pDatatype; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct DOCINFO { public int cbSize; public string docName; public string output; public string datatype; public int type; }
  [StructLayout(LayoutKind.Sequential)]
  struct BITMAPINFOHEADER {
    public int biSize, biWidth, biHeight; public short biPlanes, biBitCount;
    public int biCompression, biSizeImage, biXPelsPerMeter, biYPelsPerMeter, biClrUsed, biClrImportant;
  }

  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool OpenPrinterW(string name, out IntPtr h, IntPtr defaults);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern int StartDocPrinterW(IntPtr h, int level, ref DOC_INFO_1 info);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool WritePrinter(IntPtr h, byte[] buf, int count, out int written);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool AbortPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern int DocumentPropertiesW(IntPtr hwnd, IntPtr h, string name, IntPtr output, IntPtr input, int mode);

  [DllImport("gdi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateDCW(string driver, string device, string port, IntPtr devmode);
  [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
  [DllImport("gdi32.dll")] static extern int GetDeviceCaps(IntPtr dc, int index);
  [DllImport("gdi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern int StartDocW(IntPtr dc, ref DOCINFO info);
  [DllImport("gdi32.dll", SetLastError = true)] static extern int StartPage(IntPtr dc);
  [DllImport("gdi32.dll", SetLastError = true)] static extern int EndPage(IntPtr dc);
  [DllImport("gdi32.dll", SetLastError = true)] static extern int EndDoc(IntPtr dc);
  [DllImport("gdi32.dll")] static extern int AbortDoc(IntPtr dc);
  [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr dc, int mode);
  [DllImport("gdi32.dll")] static extern bool SetBrushOrgEx(IntPtr dc, int x, int y, IntPtr old);
  [DllImport("gdi32.dll", SetLastError = true)]
  static extern int StretchDIBits(IntPtr dc, int x, int y, int w, int h, int sx, int sy, int sw, int sh,
    IntPtr bits, ref BITMAPINFOHEADER info, uint usage, uint rop);

  static Exception Fail(string step) {
    int code = Marshal.GetLastWin32Error();
    return new Exception(step + " failed: " + new Win32Exception(code).Message + " (" + code + ")");
  }

  /** Sends bytes to the queue untouched. Returns the job id. */
  public static int SendRaw(string printer, string title, string dataType, byte[] data, string outputFile) {
    IntPtr h;
    if (!OpenPrinterW(printer, out h, IntPtr.Zero)) throw Fail("Opening the printer");
    try {
      DOC_INFO_1 info = new DOC_INFO_1();
      info.pDocName = title; info.pDatatype = dataType; info.pOutputFile = outputFile;
      int id = StartDocPrinterW(h, 1, ref info);
      if (id == 0) throw Fail("Starting the cut job");
      int written;
      if (!WritePrinter(h, data, data.Length, out written)) {
        Exception e = Fail("Sending the cut job"); AbortPrinter(h); throw e;
      }
      if (written != data.Length) {
        AbortPrinter(h);
        throw new Exception("Only " + written + " of " + data.Length + " bytes of the cut job were accepted");
      }
      if (!EndDocPrinter(h)) throw Fail("Finishing the cut job");
      return id;
    } finally { ClosePrinter(h); }
  }

  /** The user's own driver settings (Printing Preferences) with the label's page size put in. */
  static IntPtr LabelDevMode(string printer, double widthMm, double lengthMm) {
    IntPtr h;
    if (!OpenPrinterW(printer, out h, IntPtr.Zero)) throw Fail("Opening the printer");
    IntPtr dm = IntPtr.Zero;
    try {
      int size = DocumentPropertiesW(IntPtr.Zero, h, printer, IntPtr.Zero, IntPtr.Zero, 0);
      if (size <= 0) throw Fail("Reading the driver settings");
      dm = Marshal.AllocHGlobal(size);
      if (DocumentPropertiesW(IntPtr.Zero, h, printer, dm, IntPtr.Zero, 2) != 1) throw Fail("Reading the driver settings");
      int fields = Marshal.ReadInt32(dm, 72);
      // orientation, paper size, length, width and copies are set here; a named form would override them
      Marshal.WriteInt32(dm, 72, (fields | 0x1 | 0x2 | 0x4 | 0x8 | 0x100) & ~0x10000);
      Marshal.WriteInt16(dm, 76, 1);
      Marshal.WriteInt16(dm, 78, 256);
      Marshal.WriteInt16(dm, 80, (short)Math.Round(lengthMm * 10));
      // rounded down: the printer refuses pages wider than its 4.25 in
      Marshal.WriteInt16(dm, 82, (short)Math.Floor(widthMm * 10));
      Marshal.WriteInt16(dm, 86, 1);
      if (DocumentPropertiesW(IntPtr.Zero, h, printer, dm, dm, 8 | 2) != 1) throw Fail("Setting the label size");
      return dm;
    } catch { if (dm != IntPtr.Zero) Marshal.FreeHGlobal(dm); throw; }
    finally { ClosePrinter(h); }
  }

  static IntPtr LabelDC(string printer, double widthMm, double lengthMm) {
    IntPtr dm = LabelDevMode(printer, widthMm, lengthMm);
    try {
      IntPtr dc = CreateDCW("WINSPOOL", printer, null, dm);
      if (dc == IntPtr.Zero) throw Fail("Opening the printer driver");
      return dc;
    } finally { Marshal.FreeHGlobal(dm); }
  }

  /** What the driver makes of a page size: dpi x, dpi y, page w, page h, offset x, offset y, printable w, h (px). */
  static int[] Caps(IntPtr dc) {
    int[] index = { 88, 90, 110, 111, 112, 113, 8, 10 };
    return Array.ConvertAll(index, delegate(int i) { return GetDeviceCaps(dc, i); });
  }
  public static int[] PageCaps(string printer, double widthMm, double lengthMm) {
    IntPtr dc = LabelDC(printer, widthMm, lengthMm);
    try { return Caps(dc); } finally { DeleteDC(dc); }
  }

  /** Prints the picture over the whole page. Refuses, before starting a job, when the driver won't take the size. */
  public static int PrintPage(string printer, string title, Bitmap bmp, double widthMm, double lengthMm, string outputFile) {
    IntPtr dc = LabelDC(printer, widthMm, lengthMm);
    try {
      int[] c = Caps(dc);
      double gotW = c[2] * 25.4 / c[0], gotL = c[3] * 25.4 / c[1];
      if (Math.Abs(gotW - widthMm) > 0.3 || Math.Abs(gotL - lengthMm) > 0.3)
        throw new Exception(String.Format(System.Globalization.CultureInfo.InvariantCulture,
          "PAGE_SIZE {0:0.0} {1:0.0} {2:0.0} {3:0.0}", widthMm, lengthMm, gotW, gotL));
      DOCINFO info = new DOCINFO();
      info.cbSize = Marshal.SizeOf(typeof(DOCINFO)); info.docName = title; info.output = outputFile;
      int id = StartDocW(dc, ref info);
      if (id <= 0) throw Fail("Starting the print job");
      BitmapData bits = null;
      try {
        if (StartPage(dc) <= 0) throw Fail("Starting the page");
        bits = bmp.LockBits(new Rectangle(0, 0, bmp.Width, bmp.Height), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
        BITMAPINFOHEADER head = new BITMAPINFOHEADER();
        head.biSize = Marshal.SizeOf(typeof(BITMAPINFOHEADER));
        head.biWidth = bmp.Width; head.biHeight = -bmp.Height; // top row first
        head.biPlanes = 1; head.biBitCount = 24;
        SetStretchBltMode(dc, 4);
        SetBrushOrgEx(dc, 0, 0, IntPtr.Zero);
        // 0,0 is the corner of the printable area, so step back to the corner of the page
        int w = (int)Math.Round(widthMm / 25.4 * c[0]), l = (int)Math.Round(lengthMm / 25.4 * c[1]);
        int rows = StretchDIBits(dc, -c[4], -c[5], w, l, 0, 0, bmp.Width, bmp.Height, bits.Scan0, ref head, 0, 0x00CC0020);
        if (rows == 0 || rows == -1) throw Fail("Drawing the label");
        if (EndPage(dc) <= 0) throw Fail("Finishing the page");
        if (EndDoc(dc) <= 0) throw Fail("Finishing the print job");
      } catch { AbortDoc(dc); throw; }
      finally { if (bits != null) bmp.UnlockBits(bits); }
      return id;
    } finally { DeleteDC(dc); }
  }
}
"@

$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$asTask = [WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$asTaskOf = $asTask | Where-Object { $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation*1' } | Select-Object -First 1
$asTaskVoid = $asTask | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1
function Wait-Result($op, [type]$type) { $asTaskOf.MakeGenericMethod($type).Invoke($null, @($op)).GetAwaiter().GetResult() }
function Wait-Done($op) { $null = $asTaskVoid.Invoke($null, @($op)).GetAwaiter().GetResult() }
function Open-File([string]$path) { Wait-Result ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile]) }

function Convert-PdfPage([string]$path, [int]$width, [int]$height) {
  $bmp = Read-PdfPage $path $width $height
  if ($bmp.Width -eq $width) { return $bmp }
  # The renderer multiplies the size by the display's scaling (150% and so on); take that back out.
  $k = $width / $bmp.Width
  $bmp.Dispose()
  Read-PdfPage $path ([Math]::Round($width * $k)) ([Math]::Round($height * $k))
}

function Read-PdfPage([string]$path, [int]$width, [int]$height) {
  $doc = Wait-Result ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync((Open-File $path))) ([Windows.Data.Pdf.PdfDocument])
  $page = $doc.GetPage(0)
  $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
  try {
    $o = New-Object Windows.Data.Pdf.PdfPageRenderOptions
    $o.DestinationWidth = $width
    $o.DestinationHeight = $height
    $o.IsIgnoringHighContrast = $true
    $o.BitmapEncoderId = [Windows.Graphics.Imaging.BitmapEncoder]::BmpEncoderId
    Wait-Done ($page.RenderToStreamAsync($stream, $o))
    $source = [Drawing.Bitmap]::FromStream([IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream))
    try {
      # a copy, because a Bitmap needs its stream for as long as it lives
      return $source.Clone((New-Object Drawing.Rectangle 0, 0, $source.Width, $source.Height), [Drawing.Imaging.PixelFormat]::Format24bppRgb)
    } finally { $source.Dispose() }
  } finally { $page.Dispose(); $stream.Dispose() }
}

function Convert-Heic([string]$from, [string]$to) {
  $in = Wait-Result ((Open-File $from).OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $out = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
  try {
    $decoder = Wait-Result ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($in)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $pixels = Wait-Result ($decoder.GetSoftwareBitmapAsync(
        [Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Straight,
        (New-Object Windows.Graphics.Imaging.BitmapTransform),
        [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation,
        [Windows.Graphics.Imaging.ColorManagementMode]::ColorManageToSRgb)) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $encoder = Wait-Result ([Windows.Graphics.Imaging.BitmapEncoder]::CreateAsync(
        [Windows.Graphics.Imaging.BitmapEncoder]::PngEncoderId, $out)) ([Windows.Graphics.Imaging.BitmapEncoder])
    $encoder.SetSoftwareBitmap($pixels)
    Wait-Done ($encoder.FlushAsync())
    $file = [IO.File]::Create($to)
    try { [IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($out.GetInputStreamAt(0)).CopyTo($file) } finally { $file.Dispose() }
  } finally { $in.Dispose(); $out.Dispose() }
}

# USB printers by port, as they name themselves (e.g. PrimeraLX610), whatever the queue is called.
function Get-UsbModels {
  $models = @{}
  foreach ($key in Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Enum\USBPRINT\*\*' -ErrorAction SilentlyContinue) {
    $port = (Get-ItemProperty -LiteralPath (Join-Path $key.PSPath 'Device Parameters') -ErrorAction SilentlyContinue).PortName
    if ($port) { $models[$port] = $key.PSParentPath.Split('\')[-1] }
  }
  $models
}

function Get-DriverVersion([string]$name) {
  [int](Get-PrinterDriver -Name $name | Sort-Object MajorVersion -Descending | Select-Object -First 1).MajorVersion
}

function Invoke-Request($r) {
  switch ($r.op) {
    'queues' {
      $usb = Get-UsbModels
      return @{ queues = @(Get-Printer | ForEach-Object {
            @{ name = $_.Name; driver = $_.DriverName; port = $_.PortName; device = [string]$usb[$_.PortName]; status = [string]$_.PrinterStatus }
          }) }
    }
    'state' {
      $p = Get-Printer -Name $r.queue
      $jobs = @()
      if ($p.JobCount -gt 0) {
        $jobs = @(Get-PrintJob -PrinterName $r.queue | ForEach-Object { [string]$_.JobStatus })
      }
      return @{ status = [string]$p.PrinterStatus; jobs = $jobs }
    }
    'describe' {
      $d = Get-DriverVersion (Get-Printer -Name $r.queue).DriverName
      return @{ driverVersion = $d; caps = [LabelPrinter]::PageCaps($r.queue, $r.widthMm, $r.lengthMm) }
    }
    'raw' {
      # v4 drivers don't take RAW; their name for bytes passed straight through is XPS_PASS
      $type = if ((Get-DriverVersion (Get-Printer -Name $r.queue).DriverName) -ge 4) { 'XPS_PASS' } else { 'RAW' }
      return @{ job = [LabelPrinter]::SendRaw($r.queue, $r.title, $type, [Convert]::FromBase64String($r.data), $r.output) }
    }
    'pdf' {
      $bmp = Convert-PdfPage $r.path $r.widthPx $r.heightPx
      try { return @{ job = [LabelPrinter]::PrintPage($r.queue, $r.title, $bmp, $r.widthMm, $r.lengthMm, $r.output) } }
      finally { $bmp.Dispose() }
    }
    'render' {
      $bmp = Convert-PdfPage $r.path $r.widthPx $r.heightPx
      try { $bmp.Save($r.output, [Drawing.Imaging.ImageFormat]::Png) } finally { $bmp.Dispose() }
      return @{}
    }
    'heic' { Convert-Heic $r.path $r.output; return @{} }
  }
  throw "Unknown request $($r.op)"
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
  if (-not $line) { continue }
  try {
    $request = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line)) | ConvertFrom-Json
    $reply = @{ ok = $true; value = (Invoke-Request $request) }
  } catch {
    $e = $_.Exception
    while ($e.InnerException) { $e = $e.InnerException }
    $reply = @{ ok = $false; error = $e.Message }
  }
  $json = ConvertTo-Json $reply -Compress -Depth 6
  [Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)))
}
`
