using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.AI;
using PoeChatBot.Modules.Chat.Contracts;

namespace PoeChatBot.Modules.Chat.Features.ChatStream;

internal static class ChatStreamEndpoint
{
    internal static void Map(IEndpointRouteBuilder group)
    {
        group.MapPost("/stream", Handle);
    }

    internal static IResult Handle(ChatStreamRequest request, IChatClient chatClient, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Message))
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                ["message"] = ["Message is required."],
            });
        }

        return TypedResults.ServerSentEvents(
            ChatStreamHandler.StreamAsync(chatClient, request.Message, cancellationToken),
            eventType: "delta");
    }
}
