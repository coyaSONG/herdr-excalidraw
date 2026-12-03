// The same resolution build.mjs gives the bundle: @excalidraw/element imports
// @excalidraw/math/ellipse, which that package exports for types only.
import { plugin } from "bun";

plugin({
  name: "excalidraw-math-ellipse",
  setup(b) {
    b.onLoad({ filter: /@excalidraw[\\/]element[\\/]dist[\\/].*index\.js$/ }, async (args) => ({
      contents: (await Bun.file(args.path).text()).replaceAll("\"@excalidraw/math/ellipse\"", "\"@excalidraw/math\""),
      loader: "js",
    }));
  },
});
