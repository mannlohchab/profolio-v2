// Browser entry point. Importing ffi.zig exports the engine's own C ABI (zledger_*).
// The zx_* functions only read engine state, or call merkle.zig and std's CRC-32.
const std = @import("std");
const ffi = @import("ffi.zig");
const ledger = @import("ledger.zig");
const merkle = @import("merkle.zig");
const orderbook = @import("orderbook.zig");

comptime {
    _ = ffi;
}

const RECORD = 4 + @sizeOf(ledger.LedgerEntry);

var scratch: [1 << 20]u8 align(16) = undefined;

export fn zx_scratch() [*]u8 {
    return &scratch;
}

/// Every resting order: bids then asks, oldest first inside each price level.
export fn zx_orders(engine: *ffi.Engine, out: [*]orderbook.Order, max: usize) usize {
    var n: usize = 0;
    for ([_]*std.AutoArrayHashMap(i64, orderbook.PriceLevel){ &engine.book.bids, &engine.book.asks }) |side| {
        for (side.values()) |level| {
            var node = level.head;
            while (node) |cur| : (node = cur.next) {
                if (n == max) return n;
                out[n] = cur.data;
                n += 1;
            }
        }
    }
    return n;
}

export fn zx_balances(engine: *ffi.Engine, out: [*]ledger.Ledger.BalanceDump, max: usize) usize {
    return engine.ledger.exportBalances(out[0..max]);
}

export fn zx_crc32(ptr: [*]const u8, len: usize) u32 {
    return std.hash.Crc32.hash(ptr[0..len]);
}

export fn zx_leaf(ptr: [*]const u8, len: usize, out: *merkle.Hash) void {
    out.* = merkle.leaf(ptr[0..len]);
}

/// Merkle root over the 48-byte payloads of `n` WAL records.
export fn zx_root(records: [*]const u8, n: usize, out: *merkle.Hash) bool {
    const leaves = std.heap.page_allocator.alloc(merkle.Hash, n) catch return false;
    defer std.heap.page_allocator.free(leaves);
    for (leaves, 0..) |*h, i| h.* = merkle.leaf(records[i * RECORD + 4 ..][0 .. RECORD - 4]);
    out.* = merkle.root(std.heap.page_allocator, leaves) catch return false;
    return true;
}

export fn zx_verify(payload: [*]const u8, index: usize, sibs: [*]const merkle.Hash, n: usize, root: *const merkle.Hash) bool {
    return merkle.verify(merkle.leaf(payload[0 .. RECORD - 4]), index, sibs[0..n], root.*);
}
