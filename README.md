# DynaGeo Web

Open `index.html` in a modern browser. No build step is required. Use the Language selector in Settings to switch between English and German; your choice is stored in the browser. German uses decimal commas in numbers and expressions; separate affine matrix entries with semicolons. Use the grouped Tool menu to choose a construction. Use the star beside any tool in the tool menu to add or remove it from the favorites bar; you can also use × on a pinned tool to remove it. Favorites are stored in your browser and remain available on later visits; the hint at the bottom of the drawing describes the next selection. Newly created objects are selected automatically. Select and drag free points to update dependent constructions. Drag the blank drawing to pan. Use the mouse wheel to zoom around the pointer; grid lines adapt to the zoom level, and snapping follows the visible grid. Choose Delete and click an object, or select it and press Delete. If other objects depend on it, choose whether to delete them too or remove only the selected object. When dependents are kept, the removed object remains internally as part of their construction; Undo restores it.

The tool menu and favorites use adapted original DynaGeo icons; their source and license are documented in `assets/legacy-icons/README.md`.

A polygon is closed by selecting its first vertex again. A regular polygon uses its first two vertices and a side count. Circle intersections are selected by choosing each object near the intended crossing. Objects such as midpoints, intersections, constrained points, and transformed figures follow their defining objects. Double-click an annotation, image, or numeric value with Select, or click it with its matching tool, to edit it. Use the object dropdown in the Properties panel to select an object and inspect its details, change its color, or restore the default color. On small screens, open the panel with the Properties button. Rename the drawing from Settings. Select a point to change its coordinates, fix or unfix it, or release it from a parent object in the Properties panel. Settings contains **Snap** for free points and **Axis numbers** to toggle coordinate labels; at 100% zoom each grid square represents one unit, and subdivisions change with zoom. Coordinates, lengths, areas, and affine translations use this scale. Displayed and entered coordinates, including affine-map coefficients, use the usual axes: x increases to the right and y increases upward.

Distances, angles, and areas are available to expressions using their names without spaces, such as `Distance1`, `Length1`, `Angle1`, and `Area1`. Expressions support arithmetic, parentheses, `pi`, `e`, and the functions `sin`, `cos`, `tan`, `sqrt`, `abs`, `log`, and `exp`. Angles are measured in degrees; trigonometric functions take radians. Number and expression values can also be referenced by name. A point’s coordinates are available as `A_x` and `A_y` for a point named A.

Save downloads a JSON drawing, including its dependencies and images; Open reads this format. Older saved drawings retain their geometry, but coordinate and measurement values in their expressions now use one unit per grid square. The original Delphi `.geo` and `.geox` formats are not yet supported. Intersections use a numerical search for histories containing more than six circle inversions. That search is labeled approximate and may miss very close crossings. Inverted and repeatedly mapped curves are drawn using sampled points; their lengths are numerical estimates marked with ≈ and are omitted when they do not converge. Browser verification and additional numerical edge cases are still in progress.

Run the interaction and expression checks with:

```sh
node tests/geometry-interactions.cjs
node tests/expressions.cjs
node tests/conics.cjs
node tests/rational.cjs
```
