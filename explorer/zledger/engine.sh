#!/usr/bin/env bash
# Builds engine.wasm and records native timings from the real zledger sources.
#   ZLEDGER_DIR=/path/to/zledger ./engine.sh
# The engine repo is only read. Work happens on a temporary copy with these changes:
#   - db_writer.zig is replaced by a stub, so libpq is not needed
#   - WASM only: a u64 count is narrowed to usize, the order-id counter is a plain u64
#     (one thread), and fsync is a no-op on the in-memory disk
set -euo pipefail
cd "$(dirname "$0")"
: "${ZLEDGER_DIR:?set ZLEDGER_DIR to the zledger directory that contains src/ffi.zig}"
runs=${RUNS:-401}
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/native" "$tmp/wasm" "$tmp/data"
for d in native wasm; do
	cp "$ZLEDGER_DIR"/src/{ffi,matching,ledger,orderbook,merkle,persist}.zig "$tmp/$d/"
	cp engine/db_writer_stub.zig "$tmp/$d/db_writer.zig"
	cp engine/{explore,record}.zig "$tmp/$d/"
done
sed -i -E \
	-e 's/const count = std\.mem\.readInt\(u64, hdr\[8\.\.16\], \.little\);/const count: usize = @intCast(std.mem.readInt(u64, hdr[8..16], .little));/' \
	-e 's/try ((self\.)?file)\.sync\(\)/try noSync(\1)/' "$tmp/wasm/persist.zig"
printf '\nfn noSync(_: std.fs.File) !void {}\n' >>"$tmp/wasm/persist.zig"
sed -i 's/std\.atomic\.Value(u64)/Cell/' "$tmp/wasm/orderbook.zig"
cat >>"$tmp/wasm/orderbook.zig" <<'ZIG'
const Cell = struct {
    raw: u64,
    fn init(v: u64) Cell {
        return .{ .raw = v };
    }
    pub fn load(self: *const Cell, comptime _: anytype) u64 {
        return self.raw;
    }
    pub fn store(self: *Cell, v: u64, comptime _: anytype) void {
        self.raw = v;
    }
    pub fn fetchAdd(self: *Cell, v: u64, comptime _: anytype) u64 {
        defer self.raw += v;
        return self.raw;
    }
};
ZIG

node --input-type=module -e 'import { scenario } from "./scenario.mjs"; console.log(scenario().map((o) => o.line).join("\n"))' >scenario.txt
# Compile both targets at once. The recorder runs only after both finish, so timings stay clean.
(cd "$tmp/wasm" && zig build-exe explore.zig -target wasm32-wasi -O ReleaseSmall -fno-entry -rdynamic -mexec-model=reactor) &
wasm=$!
(cd "$tmp/native" && zig build-exe record.zig -O ReleaseFast) &
native=$!
wait "$wasm"
wait "$native"
cp "$tmp/wasm/explore.wasm" engine.wasm
"$tmp/native/record" scenario.txt "$tmp/data" "$runs" >"$tmp/ns.txt"
mkdir -p recorded
cp "$tmp/data/run0/ledger.wal" "$tmp/data/run0/orders.wal" recorded/
RUNS=$runs node -e '
const fs = require("fs");
const ns = fs.readFileSync(process.argv[1], "utf8").trim().split("\n").map(Number);
fs.writeFileSync("recorded/timing.json", JSON.stringify({ runs: +process.env.RUNS, cpu: require("os").cpus()[0].model.trim(), zig: process.argv[2], ns }) + "\n");
' "$tmp/ns.txt" "$(zig version)"
ls -l engine.wasm recorded
