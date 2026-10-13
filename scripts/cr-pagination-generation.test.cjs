const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-19: pagination results are bound to their filter generation", () => {
  const source = read("src/screens/DirectoryScreen.tsx");
  const fn = source.slice(
    source.indexOf("const loadMoreDirectoryPlaces = useCallback(() => {"),
    source.indexOf("const sections = useMemo(")
  );

  // Page requests must be keyed to a query/filter generation.
  assert.match(
    fn,
    /directoryRequestGeneration/,
    "pagination must key requests to a filter generation"
  );
  // Results from a stale generation must be discarded, not appended.
  const thenIdx = fn.indexOf(".then((nextPlaces)");
  const afterThen = fn.slice(thenIdx);
  assert.match(
    afterThen,
    /!== generation|generation mismatch|stale/i,
    "stale-generation results must be discarded"
  );
  // The reload effect must invalidate in-flight page requests on filter
  // change (bump the generation), not only cancel its own fetch.
  const reloadStart = source.indexOf("useEffect(() => {", source.indexOf("const alphabet = useMemo("));
  const reload = source.slice(reloadStart, source.indexOf("}, [alphabet, i18n.language", reloadStart));
  assert.match(
    reload,
    /\+\+directoryRequestGeneration\.current/,
    "filter reload must bump the pagination generation"
  );
  assert.match(reload, /setDirectoryLoadingMore\(false\)/, "filter reload must reset the previous page request");
  assert.match(fn, /activeFilterSignature\.current !== requestFilterSignature/, "page results must match the active filters");
  assert.match(fn, /\.finally\(\(\) => \{[\s\S]*directoryRequestGeneration\.current === generation/, "stale requests cannot clear newer loading state");
});
