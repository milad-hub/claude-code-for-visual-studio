using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class ErrorReportTests
{
    private static readonly ErrorRow[] Rows =
    [
        new() { Severity = ErrorSeverity.Message, Code = "IDE0005", Text = "Using is unnecessary", Project = "Shop", File = @"C:\Work\Shop\src\Order.cs", Line = 1, Column = 1 },
        new() { Severity = ErrorSeverity.Warning, Code = "CS0168", Text = "Never used", Project = "Shop", File = @"C:\Work\Shop\src\Order.cs", Line = 3, Column = 9 },
        new() { Severity = ErrorSeverity.Error, Code = "CS0103", Text = "The name 'b'\r\n  does not exist", Project = "Shop (net10.0)", File = @"C:\Work\Shop\src\Order.cs", Line = 20, Column = 5 },
        new() { Severity = ErrorSeverity.Error, Code = "CS0103", Text = "The name 'b'\r\n  does not exist", Project = "Shop (net8.0)", File = @"c:\work\shop\src\Order.cs", Line = 20, Column = 5 },
        new() { Severity = ErrorSeverity.Error, Code = "CS0103", Text = "The name 'a' does not exist", Project = "Shop", File = @"C:\Work\Shop\src\BigOrder.cs", Line = 7, Column = 0 },
        new() { Severity = ErrorSeverity.Error, Text = "Package not found", Project = "Shop" },
        new() { Severity = ErrorSeverity.Warning, Code = "X1", Text = "Elsewhere", File = @"D:\Shared\Tax.cs" },
    ];

    [Fact]
    public void PickedRowsNameTheirFileWhenItIsThere()
    {
        var picked = ErrorReport.Picked([.. Rows, new() { Severity = ErrorSeverity.Warning, Code = "CS2029", Text = "Odd", File = @"C:\Work\Shop\CSC", Line = 1 }, new() { Severity = ErrorSeverity.Warning, Code = "CS2030", Text = "Odd too", File = "CSC" }], path => !path.Contains("Tax") && !path.EndsWith("CSC", StringComparison.Ordinal));
        Assert.Equal(0, (int)picked["more"]!);
        Assert.Equal(
        [
            "error: Package not found | |",
            @"error CS0103: The name 'a' does not exist | C:\Work\Shop\src\BigOrder.cs 7-7 |",
            @"error CS0103: The name 'b' does not exist | C:\Work\Shop\src\Order.cs 20-20 |",
            "warning CS2029: Odd | |",
            @"warning CS0168: Never used | C:\Work\Shop\src\Order.cs 3-3 |",
            "warning CS2030: Odd too | |",
            "warning X1: Elsewhere | | Tax.cs",
            @"message IDE0005: Using is unnecessary | C:\Work\Shop\src\Order.cs 1-1 |",
        ], picked["items"]!.AsArray().Select(i => $"{i!["text"]} | {(i["file"] is { } f ? $"{f["path"]} {f["from"]}-{f["to"]} " : "")}| {i["missing"]}".TrimEnd()));
    }

    [Fact]
    public void WhatIsUnderlinedIsTakenFromTheErrorList()
    {
        ErrorRow At(int line, string text = "seen") => new() { File = @"c:\work\shop\SRC\order.cs", Line = line, Text = text };
        Assert.Equal(["CS0103", "CS0103"], ErrorReport.Listed(Rows, [At(20)]).Select(r => r.Code));
        Assert.Equal(["CS0168", "CS0103", "CS0103"], ErrorReport.Listed(Rows, [At(3), At(20)]).Select(r => r.Code));
        Assert.Equal(["seen"], ErrorReport.Listed(Rows, [At(1)]).Select(r => r.Text));
        Assert.Equal(["seen"], ErrorReport.Listed([], [At(20)]).Select(r => r.Text));
    }

    [Fact]
    public void AtMostFiftyRowsArePicked()
    {
        var picked = ErrorReport.Picked(Enumerable.Range(1, 70).Select(i => new ErrorRow { Text = new string('x', 3000), File = @"C:\Work\a.cs", Line = i }), _ => true);
        Assert.Equal((50, 20), (picked["items"]!.AsArray().Count, (int)picked["more"]!));
        Assert.True(((string)picked["items"]![0]!["text"]!).Length <= 2001);
    }

    private static string[] Read(string input = "{}", bool open = true, bool building = false, ErrorRow[]? rows = null) =>
        ErrorReport.Create(rows ?? Rows, JsonNode.Parse(input)!.AsObject(), @"C:\Work\Shop", open, building).ToString().Split('\n');

    [Fact]
    public void ErrorsComeFirstThenFileAndLineAndDoublesAreJoined() => Assert.Equal(
    [
        "Error List: 3 errors, 2 warnings, 1 message.",
        "Rows come from the last build and from open files, so they can be older than the last edit.",
        "error: Package not found [Shop]",
        @"src\BigOrder.cs(7,1): error CS0103: The name 'a' does not exist [Shop]",
        @"src\Order.cs(20,5): error CS0103: The name 'b' does not exist [Shop (net10.0), Shop (net8.0)]",
        @"src\Order.cs(3,9): warning CS0168: Never used [Shop]",
        @"D:\Shared\Tax.cs: warning X1: Elsewhere",
    ], Read());

    [Theory]
    [InlineData("Order.cs")]
    [InlineData("src/order.cs")]
    [InlineData("./src/Order.cs")]
    [InlineData(@"C:\\Work\\Shop\\src\\Order.cs")]
    public void AFileCanBeNamedInSeveralWays(string file)
    {
        var lines = Read($$"""{"file":"{{file}}"}""");
        Assert.EndsWith(": 1 error, 1 warning, 1 message.", lines[0]);
        Assert.Equal(4, lines.Length);
        Assert.DoesNotContain(lines, l => l.Contains("BigOrder"));
    }

    [Theory]
    [InlineData("error", 3)]
    [InlineData("warning", 2)]
    [InlineData("message", 1)]
    public void OneKindCanBeAskedFor(string severity, int count)
    {
        var lines = Read($$"""{"severity":"{{severity}}"}""");
        Assert.Equal(count, lines.Length - 2);
        Assert.All(lines.Skip(2), l => Assert.Contains(severity, l));
    }

    [Fact]
    public void SaysWhatTheListCannotTell()
    {
        Assert.Contains("A build is running", Read(building: true)[1]);
        Assert.Equal("Error List: 0 errors, 0 warnings, 0 messages.", Read(rows: [])[0]);
        Assert.Contains("No solution or folder is open", Assert.Single(Read(rows: [], open: false)));
        Assert.Throws<ArgumentException>(() => Read("""{"severity":"fatal"}"""));
        Assert.Throws<ArgumentException>(() => Read("""{"file":5}"""));
        Assert.EndsWith("20 more entries were left out.", Read(rows: Enumerable.Range(1, 120).Select(i => new ErrorRow { Text = "x", File = "a.cs", Line = i }).ToArray())[^1]);
    }
}
