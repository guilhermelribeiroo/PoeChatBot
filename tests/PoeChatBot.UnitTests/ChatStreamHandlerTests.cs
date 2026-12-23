using Microsoft.Extensions.AI;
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

        var chunks = await CollectAsync(ChatStreamHandler.StreamAsync(client, "hi", CancellationToken.None));

        Assert.Equal(new[] { "Hel", "lo" }, chunks);
    }

    [Fact]
    public async Task StreamAsync_sends_system_prompt_and_user_message()
    {
        var client = new FakeChatClient(["ok"]);

        await CollectAsync(ChatStreamHandler.StreamAsync(client, "hello", CancellationToken.None));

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

        await CollectAsync(ChatStreamHandler.StreamAsync(client, "hello", cts.Token));

        Assert.Equal(cts.Token, client.LastCancellationToken);
    }

    [Fact]
    public async Task StreamAsync_propagates_client_exceptions()
    {
        var client = new FakeChatClient(["partial"], new InvalidOperationException("boom"));

        var exception = await Assert.ThrowsAsync<InvalidOperationException>(
            () => CollectAsync(ChatStreamHandler.StreamAsync(client, "hello", CancellationToken.None)));

        Assert.Equal("boom", exception.Message);
    }

    private static async Task<List<string>> CollectAsync(IAsyncEnumerable<string> stream)
    {
        var result = new List<string>();
        await foreach (var item in stream)
        {
            result.Add(item);
        }

        return result;
    }
}
