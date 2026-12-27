// Stands in for the engine's db_writer.zig, which needs libpq. The explorer never passes a
// Postgres connection string, so the engine never constructs one of these.
const std = @import("std");
const ledger = @import("ledger.zig");
const ob = @import("orderbook.zig");

pub const DbWriter = struct {
    pub fn init(_: std.mem.Allocator, _: []const u8, _: *ledger.Ledger, _: bool) !*DbWriter {
        return error.Unavailable;
    }
    pub fn deinit(_: *DbWriter) void {}
    pub fn queueLedgerEntry(_: *DbWriter, _: ledger.LedgerEntry) !void {}
    pub fn queueOrder(_: *DbWriter, _: ob.Order) !void {}
    pub fn queueMatch(_: *DbWriter, _: ob.Match) !void {}
};
