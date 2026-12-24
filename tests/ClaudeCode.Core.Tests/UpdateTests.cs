using ClaudeCode.Core;
using Xunit;

public sealed class UpdateTests : IDisposable
{
    private const string Tags = "{\"stable\":\"2.1.352\",\"latest\":\"2.1.354\",\"next\":\"2.1.360\"}";
    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;
    private readonly Dictionary<string, string> variables = new();
    private DateTimeOffset time = new(2026, 12, 22, 9, 0, 0, TimeSpan.Zero);
    private string version = "2.1.348 (Claude Code)\n";
    private Func<string> answer = () => Tags;
    private int fetches;

    public void Dispose() => Directory.Delete(root, true);

    private (string Current, string? Newer)? Check() =>
        new UpdateCheck(Path.Combine(root, "own", "check.json"), root, () => { fetches++; return answer(); }, _ => version, () => time, variables.GetValueOrDefault).Check("claude.exe");

    private void Settings(string text) => File.WriteAllText(Path.Combine(root, "settings.json"), text);

    [Theory]
    [InlineData("2.1.348 (Claude Code)", "2.1.354")]
    [InlineData("2.1.99", "2.1.354")]
    [InlineData("2.1.354 (Claude Code)", null)]
    [InlineData("2.2.0", null)]
    public void ComparesNumbers(string current, string? newer)
    {
        version = current;
        Assert.Equal((current.Split(' ')[0], newer), Check());
    }

    [Fact]
    public void FollowsTheStableChannelAndNeverOffersADowngrade()
    {
        Settings("{ // mine\n \"autoUpdatesChannel\": \"stable\" }");
        Assert.Equal("2.1.352", Check()!.Value.Newer);
        version = "2.1.353";
        Assert.Null(Check()!.Value.Newer);
    }

    [Fact]
    public void AsksOnceADayAndSeesAnUpdateAtOnce()
    {
        Check();
        time += TimeSpan.FromHours(23);
        version = "2.1.354";
        Assert.Null(Check()!.Value.Newer);
        Assert.Equal(1, fetches);
        time += TimeSpan.FromHours(2);
        Check();
        Assert.Equal(2, fetches);
        time -= TimeSpan.FromDays(30);
        Check();
        Assert.Equal(3, fetches);
    }

    [Fact]
    public void StaysQuietOfflineAndTriesAgainAfterAnHour()
    {
        answer = () => throw new HttpRequestException("offline");
        Assert.Null(Check());
        Assert.Null(Check());
        Assert.Equal(1, fetches);
        answer = () => Tags;
        time += TimeSpan.FromMinutes(61);
        Assert.Equal("2.1.354", Check()!.Value.Newer);
        answer = () => throw new TaskCanceledException();
        time += TimeSpan.FromHours(25);
        Assert.Equal("2.1.354", Check()!.Value.Newer);
    }

    [Theory]
    [InlineData("[]")]
    [InlineData("<html>")]
    [InlineData("{\"latest\":\"2.1.354 <b>\"}")]
    [InlineData("{\"latest\":\"9.9.9-beta\"}")]
    [InlineData("{\"latest\":999}")]
    public void IgnoresStrangeAnswers(string text)
    {
        answer = () => text;
        Assert.Null(Check());
    }

    [Theory]
    [InlineData("DISABLE_UPDATES")]
    [InlineData("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC")]
    public void NeverAsksWhenUpdatesOrExtraTrafficAreOff(string name)
    {
        variables[name] = "1";
        Assert.Null(Check());
        variables.Clear();
        Settings($"{{\"env\":{{\"{name}\":\"1\"}}}}");
        Assert.Null(Check());
        Assert.Equal(0, fetches);
        Settings($"{{\"env\":{{\"{name}\":\"0\"}}}}");
        Assert.NotNull(Check());
    }
}
