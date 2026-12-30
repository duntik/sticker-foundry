import { IMAGE_FILE } from '../shared/images'

const PROJECT = /\.icstudio$/i

/** Splits paths opened from Finder or Explorer (dock drop, Open With, double-click) by what the app does with them. */
export function sortOpenedPaths(paths: string[]): {
  projects: string[]
  images: string[]
  ignored: string[]
} {
  const projects = paths.filter((p) => PROJECT.test(p))
  const images = paths.filter((p) => IMAGE_FILE.test(p))
  const ignored = paths.filter((p) => !PROJECT.test(p) && !IMAGE_FILE.test(p))
  return { projects, images, ignored }
}

/** The projects and images among command-line arguments (switches and the dev entry script aren't). */
export function openedPaths(args: string[]): string[] {
  const { projects, images } = sortOpenedPaths(args.filter((a) => !a.startsWith('-')))
  return [...projects, ...images]
}
