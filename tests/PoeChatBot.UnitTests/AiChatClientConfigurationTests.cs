using Microsoft.Extensions.AI;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using PoeChatBot.BuildingBlocks.Ai;

namespace PoeChatBot.UnitTests;

// Resolving the client builds the OpenAI SDK object only; no network calls are made.
public sealed class AiChatClientConfigurationTests
{
    [Fact]
    public void No_endpoint_and_no_key_throws_when_resolving_client()
    {
        using var provider = BuildProvider(new Dictionary<string, string?>
        {
            ["Ai:ChatModel"] = "test-model"
        });

        var exception = Assert.Throws<InvalidOperationException>(
            () => provider.GetRequiredService<IChatClient>());

        Assert.Contains("OPENAI_API_KEY", exception.Message);
    }

    [Fact]
    public void No_endpoint_and_whitespace_endpoint_with_no_key_throws()
    {
        using var provider = BuildProvider(new Dictionary<string, string?>
        {
            ["Ai:ChatModel"] = "test-model",
            ["Ai:Endpoint"] = "   "
        });

        Assert.Throws<InvalidOperationException>(
            () => provider.GetRequiredService<IChatClient>());
    }

    [Fact]
    public void No_endpoint_with_OPENAI_API_KEY_resolves_client()
    {
        using var provider = BuildProvider(new Dictionary<string, string?>
        {
            ["Ai:ChatModel"] = "gpt-4o-mini",
            ["OPENAI_API_KEY"] = "test-key"
        });

        Assert.NotNull(provider.GetRequiredService<IChatClient>());
    }

    [Fact]
    public void No_endpoint_with_Ai_ApiKey_resolves_client()
    {
        using var provider = BuildProvider(new Dictionary<string, string?>
        {
            ["Ai:ChatModel"] = "gpt-4o-mini",
            ["Ai:ApiKey"] = "test-key"
        });

        Assert.NotNull(provider.GetRequiredService<IChatClient>());
    }

    [Fact]
    public void Endpoint_without_key_resolves_client_with_placeholder_credential()
    {
        using var provider = BuildProvider(new Dictionary<string, string?>
        {
            ["Ai:Endpoint"] = "http://localhost:11434/v1",
            ["Ai:ChatModel"] = "qwen3:8b"
        });

        Assert.NotNull(provider.GetRequiredService<IChatClient>());
    }

    [Fact]
    public void Endpoint_with_Ai_ApiKey_resolves_client()
    {
        using var provider = BuildProvider(new Dictionary<string, string?>
        {
            ["Ai:Endpoint"] = "http://localhost:11434/v1",
            ["Ai:ChatModel"] = "qwen3:8b",
            ["Ai:ApiKey"] = "test-key"
        });

        Assert.NotNull(provider.GetRequiredService<IChatClient>());
    }

    [Fact]
    public void Missing_chat_model_throws_when_resolving_client()
    {
        using var provider = BuildProvider(new Dictionary<string, string?>
        {
            ["Ai:Endpoint"] = "http://localhost:11434/v1"
        });

        var exception = Assert.Throws<InvalidOperationException>(
            () => provider.GetRequiredService<IChatClient>());

        Assert.Contains("Ai:ChatModel", exception.Message);
    }

    private static ServiceProvider BuildProvider(Dictionary<string, string?> values)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(values)
            .Build();

        var services = new ServiceCollection();
        services.AddLogging();
        services.AddAiChatClient(configuration);

        return services.BuildServiceProvider();
    }
}
