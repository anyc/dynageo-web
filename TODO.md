# Follow-up work

The requested construction, constraint, transformation, measurement, and annotation tools have been implemented. The items below are deferred follow-up work for a later session; the implementation milestone is considered complete.

## Browser verification

- [ ] Exercise each construction tool in a real browser. Move defining points and objects to check that dependent geometry updates correctly, including degenerate and invalid configurations.
- [ ] Check selection, highlighting, dragging, direct annotation editing, color controls, snapping, and point settings with a mouse, keyboard, and touch where applicable.
- [ ] Check the grouped tool menu, favorites, and controls at desktop and narrow screen sizes.

## Persistence and history

- [ ] Audit save/open and undo/redo across all requested tools and representative combinations, including dynamically dependent and transformed objects, annotations, images, and object colors. Automated tests cover many cases, but coverage has not been established for every combination.

## Numerical and geometry limitations

- [ ] Investigate intersection edge cases, especially close or tangent crossings after deep transformation chains. Histories with more than six circle inversions use an approximate search that may miss close crossings.
- [ ] Review sampling of inverted and repeatedly mapped curves. Their displayed shapes are sampled; their lengths are numerical estimates and may be omitted if convergence is not reached.

## Documentation

- [ ] Update the README to describe direct editing of annotations and values, the point settings dialog, object colors, and the current snap behavior. It currently refers to an Edit button that has been removed.

## Original file compatibility

- [ ] Extend the partial `.geo` / `.geox` XML importer and exporter to cover remaining original construction types, annotations, macros, animation, and old binary files. Verify exported drawings in the original application and improve appearance fidelity. Unsupported constructions are currently rejected.
