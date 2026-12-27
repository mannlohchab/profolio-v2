// Native recorder: plays scenario.txt through the engine's C ABI in fresh data directories
// and prints the median wall time of each call. Usage: record <scenario> <work-dir> <runs>
const std = @import("std");
const ffi = @import("ffi.zig");

fn play(engine: *?*ffi.Engine, dir: []const u8, line: []const u8) c_int {
    var it = std.mem.tokenizeScalar(u8, line, ' ');
    const kind = it.next().?[0];
    var n: [4]i64 = .{0} ** 4;
    var asset: []const u8 = "";
    var i: usize = 0;
    while (it.next()) |tok| {
        n[i] = std.fmt.parseInt(i64, tok, 10) catch {
            asset = tok;
            continue;
        };
        i += 1;
    }
    var bal: ffi.BalanceResult = undefined;
    var res: ffi.PlaceOrderResult = undefined;
    return switch (kind) {
        'D' => ffi.zledger_deposit(engine.*, @intCast(n[0]), asset.ptr, asset.len, n[1], @intCast(n[2]), &bal),
        'W' => ffi.zledger_withdraw(engine.*, @intCast(n[0]), asset.ptr, asset.len, n[1], @intCast(n[2]), &bal),
        'P' => ffi.zledger_place_order(engine.*, @intCast(n[0]), @intCast(n[1]), 0, n[2], n[3], "BTCUSD", 6, &res),
        'C' => ffi.zledger_cancel_order(engine.*, @intCast(n[0]), @intCast(n[1])),
        'R' => blk: {
            // A crash: the old engine is dropped without deinit, then the directory is reopened.
            engine.* = ffi.zledger_engine_create_ex(dir.ptr, dir.len, null, 0);
            break :blk if (engine.* == null) 255 else 0;
        },
        else => unreachable,
    };
}

pub fn main() !void {
    const alloc = std.heap.page_allocator;
    const args = try std.process.argsAlloc(alloc);
    const text = try std.fs.cwd().readFileAlloc(alloc, args[1], 1 << 20);
    const runs = try std.fmt.parseInt(usize, args[3], 10);

    var lines = std.ArrayList([]const u8).init(alloc);
    var it = std.mem.tokenizeScalar(u8, text, '\n');
    while (it.next()) |line| try lines.append(line);

    const ns = try alloc.alloc(u64, lines.items.len * runs);
    for (0..runs) |r| {
        const dir = try std.fmt.allocPrint(alloc, "{s}/run{d}", .{ args[2], r });
        var engine = ffi.zledger_engine_create_ex(dir.ptr, dir.len, null, 0);
        if (engine == null) return error.EngineCreate;
        for (lines.items, 0..) |line, i| {
            var timer = try std.time.Timer.start();
            const rc = play(&engine, dir, line);
            ns[i * runs + r] = timer.read();
            std.mem.doNotOptimizeAway(rc);
        }
    }
    const out = std.io.getStdOut().writer();
    for (0..lines.items.len) |i| {
        const row = ns[i * runs ..][0..runs];
        std.mem.sort(u64, row, {}, std.sort.asc(u64));
        try out.print("{d}\n", .{row[runs / 2]});
    }
}
