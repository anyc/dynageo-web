# DynaGeo Web

DynaGeo Web is an incomplete, AI-generated port of the original
[DynaGeo](https://github.com/RolandMech/DynaGeo) by Roland Mechling. It only
requires a web browser. Simply open the `index.html`. No webserver or separate
script interpreter are necessary.

The app can also be directly used:
[https://dynageo-web.kicherer.org/](https://dynageo-web.kicherer.org/)

As the original, DynaGeo Web is licensed under the [GNU General Public License,
version 3](LICENSE).

The tool menu and favorites use adapted original DynaGeo icons; their source and
license are documented in `assets/legacy-icons/README.md`.

Run the interaction and expression checks with:

```sh
node tests/native-format.cjs
node tests/geometry-interactions.cjs
node tests/expressions.cjs
node tests/conics.cjs
node tests/rational.cjs
```
