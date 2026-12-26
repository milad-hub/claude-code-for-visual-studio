using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class DebugValuesTests
{
    private static DebugValue Value(string name, string value, string type = "string") => new() { Name = name, Type = type, Value = value };
    private static DebugValue Object(string name, params DebugValue[] fields) => new() { Name = name, Type = "Order", Open = () => fields };
    private static string Read(params DebugValue[] values) => DebugValues.Create("Program.Total()", values, () => false).ToString();

    [Fact]
    public void ShowsValuesAsATree()
    {
        var text = Read(Object("order", Value("Price", "19.99M", "decimal"), new DebugValue { Name = "Id", Unread = true }, new DebugValue { Name = "Lines", Unread = true }), Value("count", "3", "int"));
        Assert.EndsWith("\norder: Order\n  Price: decimal = 19.99M\n  Not read: Id, Lines\ncount: int = 3", text);
        Assert.StartsWith("Program.Total()\n", text);
        Assert.Contains("no arguments or local variables", Read());
    }

    [Fact]
    public void ASecretIsHiddenWhereverItsTextAppears()
    {
        var text = Read(
            new DebugValue { Name = "$exception", Open = () => [Value("_message", "\"no entry for hunter2\"")] },
            Value("shown", "\"sam:hunter2\""),
            Object("login", Value("password", "\"hunter2\""), Value("User", "\"sam\"")),
            Object("pin", Value("Key", "\"a\"")),
            Value("other", "\"banana\""));
        Assert.DoesNotContain("hunter2", text);
        Assert.Contains("User: string = \"sam\"", text);
        Assert.Contains("other: string = \"banana\"", text);
    }

    [Fact]
    public void ListsAndDictionariesShowTheirContents()
    {
        DebugValue Entry(string key, string value, string next = "-1") => Object("[0]", Value("hashCode", "7"), Value("next", next), Value("key", key), Value("value", value));
        DebugValue Of(string name, string type, params DebugValue[] fields) => new() { Name = name, Type = type, Open = () => fields };
        var text = Read(
            Of("lines", "System.Collections.Generic.IList<string> {System.Collections.Generic.List<string>}", Value("Count", "2"), new() { Name = "Non-Public members", Open = () => [Object("_items", Value("[0]", "\"tea\""), Value("[1]", "\"milk\""), Value("[2]", "null")), Value("_size", "2"), Value("_version", "9")] }),
            Of("names", "System.Collections.Generic.Dictionary<string, string>", new() { Name = "Count", Type = "int", Value = "not read", Unread = true }, Value("_count", "4"), Value("_freeCount", "1"), Object("_entries", Entry("\"city\"", "\"Rome\""), Entry("\"gone\"", "\"old\"", "-5"), Entry("\"password\"", "\"hunter2\""), Entry("\"copy of hunter2\"", "\"x\""), Entry("\"slack\"", "\"s\""))));
        Assert.Contains(" = Count = 2\n  [0]: string = \"tea\"\n  [1]: string = \"milk\"\nnames", text);
        Assert.Contains(" = Count = 3\n  [\"city\"]: string = \"Rome\"\n  [\"password\"]: string = (hidden", text);
        foreach (var absent in new[] { "hunter2", "gone", "slack", "_version", "[2]" }) Assert.DoesNotContain(absent, text);
    }

    [Fact]
    public void NamesOnlyAFewUnreadProperties()
    {
        DebugValue Unread(string name) => new() { Name = name, Unread = true };
        var text = Read(Object("order", [.. Enumerable.Range(1, 30).Select(i => Unread($"P{i}")), Unread("System.Collections.ICollection.Count"), Value("last", "1")]));
        Assert.Contains("Not read: P1, ", text);
        Assert.Contains("P12 and 18 more", text);
        Assert.DoesNotContain("ICollection", text);
        Assert.Contains("last: string = 1", text);
        Assert.DoesNotContain("left out", text);
    }

    [Theory]
    [InlineData("password")]
    [InlineData("dbPassword")]
    [InlineData("_pwd")]
    [InlineData("ApiToken")]
    [InlineData("secretKey")]
    [InlineData("ClientSecret")]
    [InlineData("credentials")]
    public void SecretsAreNeverShown(string name)
    {
        var opened = false;
        var hidden = new DebugValue { Name = name, Type = "Box", Value = "hunter2", Open = () => { opened = true; return [Value("inner", "hunter2")]; } };
        var text = Read(hidden, Object("login", hidden));
        Assert.DoesNotContain("hunter2", text);
        Assert.False(opened);
        Assert.Contains($"{name}: Box = (hidden", text);
    }

    [Theory]
    [InlineData("\"Server=db;Password=hunter2\"")]
    [InlineData("\"{\\\"api_key\\\": \\\"hunter2\\\"}\"")]
    [InlineData("\"Bearer hunter2\"")]
    public void TextWithASecretInItIsHidden(string value)
    {
        Assert.DoesNotContain("hunter2", Read(Value("text", value)));
        Assert.DoesNotContain("hunter2", Read(new DebugValue { Name = "$exception", Open = () => [Value("_message", value)] }));
    }

    [Theory]
    [InlineData("key", "value")]
    [InlineData("Key", "Value")]
    [InlineData("_key", "_value")]
    [InlineData("m_key", "m_value")]
    [InlineData("<Key>k__BackingField", "<Value>k__BackingField")]
    [InlineData("_name", "_value")]
    [InlineData("Item1", "Item2")]
    public void APairWithASecretKeyHidesItsValue(string key, string value)
    {
        var unread = new DebugValue { Name = "Key", Unread = true };
        var text = Read(Object("[0]", unread, Value(key, "\"password\""), Value(value, "\"hunter2\"")), Object("[1]", unread, Value(key, "\"city\""), Value(value, "\"Rome\"")));
        Assert.DoesNotContain("hunter2", text);
        Assert.Contains($"{key}: string = \"city\"", text);
        Assert.Contains($"{value}: string = \"Rome\"", text);
    }

    [Fact]
    public void AVariableCalledKeyIsHiddenNextToAVariableCalledValue()
    {
        Assert.DoesNotContain("hunter2", Read(Value("key", "\"hunter2\""), Value("value", "\"7\"")));
        Assert.DoesNotContain("hunter2", Read(Object("login", Value("key", "\"hunter2\""), Value("value", "\"7\""), Value("user", "\"sam\""))));
    }

    [Fact]
    public void AKeyWithoutAValueBesideItIsHidden()
    {
        Assert.DoesNotContain("hunter2", Read(Object("login", Value("_key", "\"hunter2\""), Value("name", "\"sam\""))));
    }

    [Fact]
    public void TheExceptionGivesOnlyItsMessage()
    {
        var text = Read(new DebugValue { Name = "$exception", Type = "System.Exception", Open = () => [Value("_stackTrace", "x1"), Value("_message", "\"No tax\"")] });
        Assert.Contains("Exception message: \"No tax\"", text);
        Assert.DoesNotContain("x1", text);
    }

    [Fact]
    public void StopsAtThreeLevelsAndTwoHundredValues()
    {
        static DebugValue Deep(int level) => new() { Name = $"level{level}", Open = () => [Deep(level + 1)] };
        var text = Read(Deep(1));
        Assert.Contains("level3", text);
        Assert.DoesNotContain("level4", text);
        var many = Read([.. Enumerable.Range(0, 20).Select(i => Object($"list{i}", [.. Enumerable.Range(0, 40).Select(n => Value($"item{n}", "1"))]))]);
        Assert.Equal(200, many.Split('\n').Count(line => line.Contains("list") || line.Contains("item")));
        Assert.Contains("list19", many);
        Assert.Contains("More values were left out.", many);
    }

    [Fact]
    public void StopsWhenTheTimeIsOver()
    {
        var asked = 0;
        var text = DebugValues.Create("f", [Object("a", Value("b", "1")), Value("c", "2")], () => ++asked > 1).ToString();
        Assert.Contains("a: Order", text);
        Assert.DoesNotContain("c: ", text);
        Assert.Contains("More values were left out.", text);
    }

    [Fact]
    public void TheFrameMustBeInTheList()
    {
        Assert.Equal(0, DebugValues.Frame([]));
        Assert.Equal(4, DebugValues.Frame(new JsonObject { ["frame"] = 4 }));
        Assert.Throws<ArgumentException>(() => DebugValues.Frame(new JsonObject { ["frame"] = -1 }));
        Assert.Throws<ArgumentException>(() => DebugValues.Frame(new JsonObject { ["frame"] = 50 }));
    }
}
