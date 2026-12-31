import type { ThemePalette } from '../../../app/composables/theme-palettes'

/** A plain colour surface: the active theme palette owns every library tone. */
export type LibrarySurface = { color: string }
export type LibrarySceneSurface = LibrarySurface & { visible: boolean }

/**
 * The library page follows the chosen theme palette, so one colour choice paints the
 * writing workspace, the library and the book home together.
 */
export function librarySurfacesFor(palette: ThemePalette): {
  background: LibrarySurface
  stage: LibrarySurface
  scene: LibrarySceneSurface
} {
  return {
    background: { color: palette.vars['--canvas'] ?? '' },
    stage: { color: palette.vars['--surface-muted'] ?? '' },
    // The retired gallery watermark stays hidden; palettes no longer paint it.
    scene: { color: palette.vars['--surface'] ?? '', visible: false }
  }
}
