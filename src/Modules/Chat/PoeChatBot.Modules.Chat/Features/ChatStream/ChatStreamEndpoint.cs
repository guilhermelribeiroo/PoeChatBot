using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.AI;
using Microsoft.Extensions.Logging;
using PoeChatBot.Modules.Chat.Contracts;

namespace PoeChatBot.Modules.Chat.Features.ChatStream;

internal sealed class ChatStreamEndpoint
{
    internal const int MaxMessageLength = 4000;

    internal static void Map(IEndpointRouteBuilder group)
    {
        group.MapPost("/stream", Handle);
    }

    internal static IResult Handle(
        ChatStreamRequest request,
        IChatClient chatClient,
        ILogger<ChatStreamEndpoint> logger,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Message))
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                ["message"] = ["Message is required."],
            });
        }

        if (request.Message.Length > MaxMessageLength)
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                ["message"] = [$"Message must be at most {MaxMessageLength} characters."],
            });
        }

        return TypedResults.ServerSentEvents(
            ChatStreamHandler.StreamAsync(chatClient, request.Message, logger, cancellationToken));
    }
}
