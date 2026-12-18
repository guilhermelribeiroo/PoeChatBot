using PoeChatBot.BuildingBlocks;
using NetArchTest.Rules;

namespace PoeChatBot.ArchitectureTests;

// Module-level rules (no cross-module references, Contracts-only access) are added
// together with the first module (Chat).
public sealed class DependencyRulesTests
{
    [Fact]
    public void BuildingBlocks_must_not_depend_on_Host()
    {
        var result = Types.InAssembly(typeof(BuildingBlocksAssemblyMarker).Assembly)
            .ShouldNot()
            .HaveDependencyOn("PoeChatBot.Host")
            .GetResult();

        Assert.True(result.IsSuccessful, Describe(result));
    }

    [Fact]
    public void BuildingBlocks_must_not_depend_on_modules()
    {
        var result = Types.InAssembly(typeof(BuildingBlocksAssemblyMarker).Assembly)
            .ShouldNot()
            .HaveDependencyOn("PoeChatBot.Modules")
            .GetResult();

        Assert.True(result.IsSuccessful, Describe(result));
    }

    private static string Describe(TestResult result) =>
        "Violating types: " + string.Join(", ", result.FailingTypeNames ?? []);
}
