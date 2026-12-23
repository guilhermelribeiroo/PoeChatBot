using System.Runtime.CompilerServices;
using Microsoft.Extensions.AI;

namespace PoeChatBot.UnitTests.Fakes;

internal sealed class FakeChatClient : IChatClient
{
    private readonly IReadOnlyList<ChatResponseUpdate> _updates;
    private readonly Exception? _exception;

    public FakeChatClient(IEnumerable<string> chunks, Exception? exception = null)
        : this(chunks.Select(chunk => new ChatResponseUpdate(ChatRole.Assistant, chunk)).ToList(), exception)
    {
    }

    private FakeChatClient(IReadOnlyList<ChatResponseUpdate> updates, Exception? exception)
    {
        _updates = updates;
        _exception = exception;
    }

    public static FakeChatClient FromUpdates(IEnumerable<ChatResponseUpdate> updates) =>
        new(updates.ToList(), exception: null);

    public List<IReadOnlyList<ChatMessage>> ReceivedMessages { get; } = [];

    public CancellationToken LastCancellationToken { get; private set; }

    public Task<ChatResponse> GetResponseAsync(
        IEnumerable<ChatMessage> messages,
        ChatOptions? options = null,
        CancellationToken cancellationToken = default) =>
        throw new NotSupportedException("FakeChatClient only supports streaming.");

    public async IAsyncEnumerable<ChatResponseUpdate> GetStreamingResponseAsync(
        IEnumerable<ChatMessage> messages,
        ChatOptions? options = null,
        [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        ReceivedMessages.Add(messages.ToList());
        LastCancellationToken = cancellationToken;

        await Task.Yield();

        foreach (var update in _updates)
        {
            cancellationToken.ThrowIfCancellationRequested();
            yield return update;
        }

        if (_exception is not null)
        {
            throw _exception;
        }
    }

    public object? GetService(Type serviceType, object? serviceKey = null) => null;

    public void Dispose()
    {
    }
}
