using ClaudeCode.Core;
using Xunit;

public sealed class BuildReportTests
{
    private static readonly ErrorRow[] Rows =
    [
        new() { Severity = ErrorSeverity.Error, Code = "CS0103", Text = "No such name", Project = "Shop", File = @"C:\Work\Order.cs", Line = 8, Column = 5 },
        new() { Severity = ErrorSeverity.Warning, Code = "CS0168", Text = "Never used", Project = "Shop", File = @"C:\Work\Order.cs", Line = 7, Column = 5 },
    ];

    private static string[] Lines(BuildOutcome build, ErrorRow[] rows) => BuildReport.Create(build, rows, @"C:\Work").ToString().Split('\n');

    [Fact]
    public void SaysHowItEndedAndNamesOnlyErrors()
    {
        var failed = Lines(new BuildOutcome { Built = 2, Failed = 1, Time = TimeSpan.FromSeconds(12.4) }, Rows);
        Assert.Equal("The build failed after 12 s: 2 of 3 projects without errors.", failed[0]);
        Assert.Equal("Error List: 1 error, 1 warning, 0 messages.", failed[1]);
        Assert.Equal("Order.cs(8,5): error CS0103: No such name [Shop]", failed[^1]);
        Assert.Equal(4, failed.Length);
        Assert.StartsWith("The build succeeded after 1 s: 3 of 3 projects", Lines(new BuildOutcome { Succeeded = true, Built = 3 }, [])[0]);
        Assert.StartsWith("The build was cancelled in Visual Studio", Lines(new BuildOutcome { Cancelled = true }, [])[0]);
        Assert.EndsWith("the reason is in the Output window of Visual Studio.", Lines(new BuildOutcome { Failed = 1 }, [])[0]);
    }

    [Theory]
    [InlineData("Shop", 0)]
    [InlineData("shop.csproj", 0)]
    [InlineData("src/Tax/Tax.vbproj", 1)]
    public void FindsAProject(string wanted, int index) => Assert.Equal(index, BuildReport.Find(wanted, [@"src\Shop\Shop.csproj", @"src\Tax\Tax.vbproj"]));

    [Fact]
    public void UnknownAndDoubleNamesListTheProjects()
    {
        Assert.Equal(@"There is no project called Sho. Projects: a\Shop.csproj, b\Shop.csproj", Assert.Throws<ArgumentException>(() => BuildReport.Find("Sho", [@"a\Shop.csproj", @"b\Shop.csproj"])).Message);
        Assert.StartsWith("There are several projects called Shop.", Assert.Throws<ArgumentException>(() => BuildReport.Find("Shop", [@"a\Shop.csproj", @"b\Shop.csproj"])).Message);
    }

    [Theory]
    [InlineData(@"C:\Work\Shop", @"C:\Work\Shop", true)]
    [InlineData(@"C:\Work\Shop\src", @"c:\work\shop", true)]
    [InlineData(@"C:\Work\Shop", @"C:\Work\Shop\web", true)]
    [InlineData(@"C:\Work\Shop2", @"C:\Work\Shop", false)]
    public void KnowsWhetherASolutionBelongsToTheChat(string solution, string chat, bool belongs) => Assert.Equal(belongs, BuildReport.Belongs(solution, chat));
}
