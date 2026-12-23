using PoeChatBot.BuildingBlocks;
using PoeChatBot.Modules.Chat;
using PoeChatBot.Modules.Chat.Contracts;
using NetArchTest.Rules;

namespace PoeChatBot.ArchitectureTests;

public sealed class DependencyRulesTests
{
    private static readonly System.Reflection.Assembly ChatAssembly = typeof(ChatModuleExtensions).Assembly;
    private static readonly System.Reflection.Assembly ChatContractsAssembly = typeof(ChatStreamRequest).Assembly;
    private static readonly System.Reflection.Assembly HostAssembly = typeof(Program).Assembly;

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

    [Fact]
    public void BuildingBlocks_is_the_only_project_with_OpenAI_access()
    {
        // Positive check: proves the OpenAI dependency is detected (it lives in a method body),
        // so the "no OpenAI" rules above are not vacuous.
        var typesWithOpenAi = Types.InAssembly(typeof(BuildingBlocksAssemblyMarker).Assembly)
            .That()
            .HaveDependencyOn("OpenAI")
            .GetTypes();

        Assert.Contains(typesWithOpenAi, type => type == typeof(PoeChatBot.BuildingBlocks.Ai.AiServiceCollectionExtensions));
    }

    [Fact]
    public void Chat_implementation_must_not_depend_on_Host()
    {
        var result = Types.InAssembly(ChatAssembly)
            .ShouldNot()
            .HaveDependencyOn("PoeChatBot.Host")
            .GetResult();

        Assert.True(result.IsSuccessful, Describe(result));
    }

    [Fact]
    public void Chat_implementation_must_not_depend_on_OpenAI()
    {
        var result = Types.InAssembly(ChatAssembly)
            .ShouldNot()
            .HaveDependencyOn("OpenAI")
            .GetResult();

        Assert.True(result.IsSuccessful, Describe(result));
    }

    [Fact]
    public void Host_must_not_depend_on_OpenAI()
    {
        var result = Types.InAssembly(HostAssembly)
            .ShouldNot()
            .HaveDependencyOn("OpenAI")
            .GetResult();

        Assert.True(result.IsSuccessful, Describe(result));
    }

    [Fact]
    public void Chat_contracts_must_not_depend_on_OpenAI()
    {
        var result = Types.InAssembly(ChatContractsAssembly)
            .ShouldNot()
            .HaveDependencyOn("OpenAI")
            .GetResult();

        Assert.True(result.IsSuccessful, Describe(result));
    }

    [Fact]
    public void Chat_implementation_must_not_reference_other_module_implementations()
    {
        // Modules may only reference other modules' Contracts assemblies, never another module's
        // implementation assembly. Implementation assembly names have no ".Contracts" suffix.
        var forbidden = ChatAssembly.GetReferencedAssemblies()
            .Select(a => a.Name!)
            .Where(name => name.StartsWith("PoeChatBot.Modules.", StringComparison.Ordinal))
            .Where(name => name != ChatAssembly.GetName().Name)
            .Where(name => !name.EndsWith(".Contracts", StringComparison.Ordinal))
            .ToList();

        Assert.Empty(forbidden);
    }

    [Fact]
    public void Host_must_not_depend_on_Chat_internals()
    {
        var result = Types.InAssembly(HostAssembly)
            .ShouldNot()
            .HaveDependencyOnAny("PoeChatBot.Modules.Chat.Features", "PoeChatBot.Modules.Chat.Prompts")
            .GetResult();

        Assert.True(result.IsSuccessful, Describe(result));
    }

    [Fact]
    public void Chat_contracts_must_not_reference_Chat_implementation()
    {
        var references = ChatContractsAssembly.GetReferencedAssemblies()
            .Select(a => a.Name)
            .ToList();

        Assert.DoesNotContain(ChatAssembly.GetName().Name, references);
    }

    private static string Describe(TestResult result) =>
        "Violating types: " + string.Join(", ", result.FailingTypeNames ?? []);
}
