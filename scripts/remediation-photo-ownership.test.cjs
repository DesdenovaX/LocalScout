const test = require("node:test");
const assert = require("node:assert/strict");
const { functions } = require("./test-support.cjs");
test("photo cleanup preserves leased, shared and non-photo paths", async () => {
  const files = new Set([
    "file:///docs/places/owned.jpg",
    "file:///docs/places/shared.jpg",
    "file:///docs/places/draft.jpg",
    "file:///docs/places-other/private.txt",
  ]);
  class File {
    constructor(uri) {
      this.uri = uri;
    }
    get exists() {
      return files.has(this.uri);
    }
    delete() {
      files.delete(this.uri);
    }
  }
  class Directory {
    constructor() {
      this.uri = "file:///docs/places";
    }
    get exists() {
      return true;
    }
    list() {
      return [...files].filter((u) => u.startsWith(this.uri + "/")).map((u) => new File(u));
    }
  }
  const api = functions(
    "src/services/photos.ts",
    [
      "photoLeases",
      "retainPhoto",
      "releasePhoto",
      "releasePhotos",
      "isLeasedPhoto",
      "isPlacePhotoUri",
      "deletePhotoFileIfUnreferenced",
      "sweepUnreferencedPhotos",
    ],
    { File, Directory, Paths: { document: "file:///docs" } }
  );
  const owner = {};
  api.retainPhoto(owner, "file:///docs/places/draft.jpg");
  assert.equal(api.deletePhotoFileIfUnreferenced("file:///docs/places-other/private.txt"), false);
  await api.sweepUnreferencedPhotos(new Set(["file:///docs/places/shared.jpg"]));
  assert.equal(files.has("file:///docs/places/owned.jpg"), false);
  assert.equal(files.has("file:///docs/places/shared.jpg"), true);
  assert.equal(files.has("file:///docs/places/draft.jpg"), true);
  api.releasePhotos(owner);
  await api.sweepUnreferencedPhotos(new Set(["file:///docs/places/shared.jpg"]));
  assert.equal(files.has("file:///docs/places/draft.jpg"), false);
});
test("photo import rolls back only its own files on failed commit and preserves committed files", async () => {
  const files = new Set(["file:///docs/places/existing.jpg"]);
  class File {
    constructor(uri) {
      this.uri = uri;
    }
    get exists() {
      return files.has(this.uri);
    }
    delete() {
      files.delete(this.uri);
    }
  }
  class Directory {
    constructor() {
      this.uri = "file:///docs/places";
    }
  }
  const api = functions(
    "src/services/photos.ts",
    ["photoLeases", "retainPhoto", "releasePhotos", "isLeasedPhoto", "isPlacePhotoUri", "deletePhotoFileIfUnreferenced", "withPhotoImport"],
    { File, Directory, Paths: { document: "file:///docs" } }
  );
  const convert = async (track) => {
    track("file:///docs/places/import.jpg");
    files.add("file:///docs/places/import.jpg");
    return ["place"];
  };
  await assert.rejects(
    api.withPhotoImport(convert, async () => {
      throw Error("disk full");
    }),
    /disk full/
  );
  assert.equal(files.has("file:///docs/places/import.jpg"), false);
  assert.equal(files.has("file:///docs/places/existing.jpg"), true);
  await assert.rejects(
    api.withPhotoImport(convert, async (value, markCommitted) => {
      markCommitted();
      throw Error("metadata failed");
    }),
    /metadata failed/
  );
  assert.equal(files.has("file:///docs/places/import.jpg"), true);
  await api.withPhotoImport(convert, async () => {});
  assert.equal(files.has("file:///docs/places/import.jpg"), true);
});
