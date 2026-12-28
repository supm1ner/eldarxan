import { readFileSync, writeFileSync, readdirSync } from "node:fs";
process.chdir("dist");
const data = (path, type) =>
  "data:" + type + ";base64," + readFileSync(path).toString("base64");
const models = {};
for (const file of readdirSync("models")) {
  const path = "./models/" + file;
  models[path] = data(path, "model/gltf-binary");
}
const page = readFileSync("index.html", "utf8")
  .replace(
    /<script type="module"[^>]+src="([^"]+)"[^>]*><\/script>/,
    (_, path) =>
      "<script>window.models=" +
      JSON.stringify(models) +
      '</script><script type="module">' +
      readFileSync(path, "utf8").replaceAll("</script", "<\\/script") +
      "</script>",
  )
  .replace(
    /<link rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/,
    (_, path) =>
      "<style>" +
      readFileSync(path, "utf8").replace(
        /url\(\.\/([^)]+\.woff2)\)/g,
        (_, name) => "url(" + data("assets/" + name, "font/woff2") + ")",
      ) +
      "</style>",
  );
writeFileSync(
  "ELDARHANKA.html",
  page + "\n<!-- " + readFileSync("PLANCK-LICENSE.txt", "utf8") + " -->",
);
