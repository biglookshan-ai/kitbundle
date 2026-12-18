import { fileURLToPath } from "node:url";
export default {
  root: fileURLToPath(new URL("../", import.meta.url)),
  test: {
    include: [
      "tests/shared-bundle-core.test.mjs",
      "extensions/addon-discount/tests/bundle-gifts.test.js",
    ],
  },
};
