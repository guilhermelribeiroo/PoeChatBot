using Microsoft.Extensions.AI;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using OpenAI;
using System.ClientModel;

namespace PoeChatBot.BuildingBlocks.Ai;

public static class AiServiceCollectionExtensions
{
    public static IServiceCollection AddAiChatClient(this IServiceCollection services, IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(services);
        ArgumentNullException.ThrowIfNull(configuration);

        services.AddChatClient(sp =>
            {
                var model = configuration["Ai:ChatModel"];
                if (string.IsNullOrWhiteSpace(model))
                {
                    throw new InvalidOperationException("Ai:ChatModel must be configured.");
                }

                var endpoint = configuration["Ai:Endpoint"];
                var apiKey = configuration["Ai:ApiKey"];
                if (string.IsNullOrWhiteSpace(apiKey))
                {
                    apiKey = configuration["OPENAI_API_KEY"];
                }

                if (string.IsNullOrWhiteSpace(endpoint))
                {
                    if (string.IsNullOrWhiteSpace(apiKey))
                    {
                        throw new InvalidOperationException(
                            "An API key is required when Ai:Endpoint is not configured. Set OPENAI_API_KEY or Ai:ApiKey.");
                    }

                    return new OpenAI.Chat.ChatClient(model, apiKey).AsIChatClient();
                }

                var credential = new ApiKeyCredential(
                    string.IsNullOrWhiteSpace(apiKey) ? "no-key-required" : apiKey);
                var options = new OpenAIClientOptions { Endpoint = new Uri(endpoint) };

                return new OpenAI.Chat.ChatClient(model, credential, options).AsIChatClient();
            })
            .UseFunctionInvocation()
            .UseLogging()
            .UseOpenTelemetry(sourceName: AiTelemetry.SourceName, configure: client => client.EnableSensitiveData = false);

        return services;
    }
}
