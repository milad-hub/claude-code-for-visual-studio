using ClaudeCode.Core;
using Xunit;

namespace Samples
{
    public class Shape
    {
        private int hidden = 1;
        public int Auto { get; set; }
        public int Short => hidden;
        public int Loops { get { while (true) hidden++; } }
        public int Counts => ++hidden;
        public int Calls => Counts;
        public virtual int Changed { get; set; }
        public static int Shared { get; set; }
        public class Inner { public int Deep { get; } = 1; }
    }

    public class Square : Shape
    {
        public override int Changed => Counts;
        public int Side { get; init; }
    }

    public class Box<T> { public T? Held { get; set; } }

    public class Crate : Box<int> { }

    public record Person(string Name) { public string Loud => Name.ToUpperInvariant(); }

    public class Twin { public int Same { get; set; } }

    public class Twin<T> { public int Same => typeof(T).GetHashCode(); }
}

public sealed class SimplePropertiesTests : IDisposable
{
    private readonly SimpleProperties simple = new([typeof(SimplePropertiesTests).Assembly.Location, typeof(object).Assembly.Location, @"C:\not there.dll", Path.Combine(Environment.SystemDirectory, "kernel32.dll")]);

    public void Dispose() => simple.Dispose();

    [Theory]
    [InlineData("Samples.Shape", "Auto")]
    [InlineData("Samples.Shape", "Short")]
    [InlineData("Samples.Shape", "Changed")]
    [InlineData("Samples.Shape {Samples.Square}", "Auto")]
    [InlineData("Samples.Square", "Side")]
    [InlineData("Samples.Shape.Inner", "Deep")]
    [InlineData("Samples.Box<string>", "Held")]
    [InlineData("object {Samples.Box<System.Collections.Generic.List<string>>}", "Held")]
    [InlineData("Samples.Crate", "Held")]
    [InlineData("Samples.Person", "Name")]
    [InlineData("System.Collections.Generic.List<string>", "Count")]
    public void AGetterThatOnlyReturnsAFieldIsSimple(string type, string property) => Assert.True(simple.Has(type, property));

    [Theory]
    [InlineData("Samples.Shape", "Loops")]
    [InlineData("Samples.Shape", "Counts")]
    [InlineData("Samples.Shape", "Calls")]
    [InlineData("Samples.Shape", "Shared")]
    [InlineData("Samples.Shape {Samples.Square}", "Changed")]
    [InlineData("Samples.Person", "Loud")]
    [InlineData("Samples.Twin", "Same")]
    [InlineData("Samples.Shape", "Missing")]
    [InlineData("Samples.Unknown", "Auto")]
    [InlineData("", "Auto")]
    public void EverythingElseIsNot(string type, string property) => Assert.False(simple.Has(type, property));
}
