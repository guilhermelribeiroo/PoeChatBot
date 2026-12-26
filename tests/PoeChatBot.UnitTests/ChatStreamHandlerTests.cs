using System.Net.ServerSentEvents;
using Microsoft.Extensions.AI;
using Microsoft.Extensions.Logging.Abstractions;
using PoeChatBot.Modules.Chat.Features.ChatStream;
using PoeChatBot.Modules.Chat.Prompts;
using PoeChatBot.UnitTests.Fakes;

namespace PoeChatBot.UnitTests;

public sealed class ChatStreamHandlerTests
{
    [Fact]
    public async Task StreamAsync_yields_text_chunks_in_order_and_skips_empty_ones()
    {
        var client = FakeChatClient.FromUpdates([
            new ChatResponseUpdate(ChatRole.Assistant, "Hel"),
            new ChatResponseUpdate(ChatRole.Assistant, string.Empty),
            new ChatResponseUpdate(ChatRole.Assistant, (string?)null),
            new ChatResponseUpdate(ChatRole.Assistant, "lo"),
        ]);

        var items = await CollectAsync(ChatStreamHandler.StreamAsync(
            client,
            "hi",
            NullLogger.Instance,
            CancellationToken.None));

        Assert.Collection(
            items,
            item => AssertItem(item, "delta", "Hel"),
            item => AssertItem(item, "delta", "lo"),
            item => AssertItem(item, "done", string.Empty));
    }

    [Fact]
    public async Task StreamAsync_sends_system_prompt_and_user_message()
    {
        var client = new FakeChatClient(["ok"]);

        await CollectAsync(ChatStreamHandler.StreamAsync(
            client,
            "hello",
            NullLogger.Instance,
            CancellationToken.None));

        var messages = Assert.Single(client.ReceivedMessages);
        Assert.Collection(
            messages,
            message =>
            {
                Assert.Equal(ChatRole.System, message.Role);
                Assert.Equal(ChatPrompts.SystemPromptV1, message.Text);
            },
            message =>
            {
                Assert.Equal(ChatRole.User, message.Role);
                Assert.Equal("hello", message.Text);
            });
    }

    [Fact]
    public async Task StreamAsync_propagates_cancellation_token()
    {
        using var cts = new CancellationTokenSource();
        var client = new FakeChatClient(["ok"]);

        await CollectAsync(ChatStreamHandler.StreamAsync(client, "hello", NullLogger.Instance, cts.Token));

        Assert.Equal(cts.Token, client.LastCancellationToken);
    }

    [Fact]
    public async Task StreamAsync_emits_error_event_instead_of_throwing_on_mid_stream_failure()
    {
        var client = new FakeChatClient(["partial"], new InvalidOperationException("boom"));

        var items = await CollectAsync(ChatStreamHandler.StreamAsync(
            client,
            "hello",
            NullLogger.Instance,
            CancellationToken.None));

        Assert.Equal("An error occurred while generating the response.", ChatStreamHandler.GenericErrorMessage);
        Assert.Collection(
            items,
            item => AssertItem(item, "delta", "partial"),
            item => AssertItem(item, "error", ChatStreamHandler.GenericErrorMessage));
    }

    [Fact]
    public async Task StreamAsync_unrelated_operation_canceled_exception_emits_error_event_instead_of_throwing()
    {
        using var innerCts = new CancellationTokenSource();
        var client = new FakeChatClient(
            ["partial"],
            new OperationCanceledException("inner timeout", innerCts.Token));

        var items = await CollectAsync(ChatStreamHandler.StreamAsync(
            client,
            "hello",
            NullLogger.Instance,
            CancellationToken.None));

        Assert.Collection(
            items,
            item => AssertItem(item, "delta", "partial"),
            item => AssertItem(item, "error", ChatStreamHandler.GenericErrorMessage));
    }

    [Fact]
    public async Task StreamAsync_pre_cancelled_token_propagates_cancellation_without_terminal_event()
    {
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        var client = new FakeChatClient(["never"]);
        var items = new List<SseItem<string>>();

        var exception = await Assert.ThrowsAnyAsync<OperationCanceledException>(async () =>
        {
            await foreach (var item in ChatStreamHandler.StreamAsync(
                client,
                "hello",
                NullLogger.Instance,
                cts.Token))
            {
                items.Add(item);
            }
        });

        Assert.Equal(cts.Token, exception.CancellationToken);
        Assert.Empty(items);
    }

    [Fact]
    public async Task StreamAsync_empty_model_reply_ends_with_done()
    {
        var client = new FakeChatClient([]);

        var items = await CollectAsync(ChatStreamHandler.StreamAsync(
            client,
            "hello",
            NullLogger.Instance,
            CancellationToken.None));

        var item = Assert.Single(items);
        AssertItem(item, "done", string.Empty);
    }

    private static void AssertItem(SseItem<string> item, string eventType, string data)
    {
        Assert.Equal(eventType, item.EventType);
        Assert.Equal(data, item.Data);
    }

    private static async Task<List<SseItem<string>>> CollectAsync(IAsyncEnumerable<SseItem<string>> stream)
    {
        var result = new List<SseItem<string>>();
        await foreach (var item in stream)
        {
            result.Add(item);
        }

        return result;
    }
}
