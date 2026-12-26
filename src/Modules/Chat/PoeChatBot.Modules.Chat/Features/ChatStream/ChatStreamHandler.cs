using System.Net.ServerSentEvents;
using System.Runtime.CompilerServices;
using Microsoft.Extensions.AI;
using Microsoft.Extensions.Logging;
using PoeChatBot.Modules.Chat.Prompts;

namespace PoeChatBot.Modules.Chat.Features.ChatStream;

internal static class ChatStreamHandler
{
    internal const string GenericErrorMessage = "An error occurred while generating the response.";

    internal static async IAsyncEnumerable<SseItem<string>> StreamAsync(
        IChatClient chatClient,
        string message,
        ILogger logger,
        [EnumeratorCancellation] CancellationToken cancellationToken)
    {
        ChatMessage[] messages =
        [
            new(ChatRole.System, ChatPrompts.SystemPromptV1),
            new(ChatRole.User, message),
        ];

        var failed = false;
        IAsyncEnumerator<ChatResponseUpdate>? enumerator = null;

        try
        {
            try
            {
                enumerator = chatClient
                    .GetStreamingResponseAsync(messages, cancellationToken: cancellationToken)
                    .GetAsyncEnumerator(cancellationToken);
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception exception)
            {
                logger.LogError(exception, "Chat streaming failed before the first update.");
                failed = true;
            }

            while (!failed && enumerator is not null)
            {
                bool hasNext;
                try
                {
                    hasNext = await enumerator.MoveNextAsync();
                }
                catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception exception)
                {
                    logger.LogError(exception, "Chat streaming failed mid-stream.");
                    failed = true;
                    break;
                }

                if (!hasNext)
                {
                    break;
                }

                if (!string.IsNullOrEmpty(enumerator.Current.Text))
                {
                    yield return new SseItem<string>(enumerator.Current.Text, "delta");
                }
            }
        }
        finally
        {
            if (enumerator is not null)
            {
                await enumerator.DisposeAsync();
            }
        }

        if (failed)
        {
            yield return new SseItem<string>(GenericErrorMessage, "error");
            yield break;
        }

        yield return new SseItem<string>(string.Empty, "done");
    }
}
