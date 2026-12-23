using System.Runtime.CompilerServices;
using Microsoft.Extensions.AI;
using PoeChatBot.Modules.Chat.Prompts;

namespace PoeChatBot.Modules.Chat.Features.ChatStream;

internal static class ChatStreamHandler
{
    internal static async IAsyncEnumerable<string> StreamAsync(
        IChatClient chatClient,
        string message,
        [EnumeratorCancellation] CancellationToken cancellationToken)
    {
        ChatMessage[] messages =
        [
            new(ChatRole.System, ChatPrompts.SystemPromptV1),
            new(ChatRole.User, message),
        ];

        await foreach (var update in chatClient.GetStreamingResponseAsync(messages, cancellationToken: cancellationToken))
        {
            if (!string.IsNullOrEmpty(update.Text))
            {
                yield return update.Text;
            }
        }
    }
}
