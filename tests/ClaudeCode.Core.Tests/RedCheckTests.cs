using Xunit;

namespace ClaudeCode.Core.Tests;

public class RedCheckTests
{
    [Fact]
    public void FailsOnPurpose() => Assert.Fail("This test fails on purpose.");
}
