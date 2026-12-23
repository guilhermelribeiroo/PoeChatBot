using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.AI;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using PoeChatBot.Modules.Chat.Contracts;
using PoeChatBot.UnitTests.Fakes;

namespace PoeChatBot.UnitTests;

public sealed class ChatStreamEndpointTests
{
    [Fact]
    public async Task Post_stream_valid_message_returns_sse_deltas()
    {
        var fake = new FakeChatClient(["Hel", "lo"]);
        using var factory = CreateFactory(fake);
        using var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/chat/stream", new ChatStreamRequest("hi"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/event-stream", response.Content.Headers.ContentType?.MediaType);

        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("event: delta", body);
        Assert.Contains("data: Hel", body);
        Assert.Contains("data: lo", body);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Post_stream_blank_message_returns_validation_problem(string? message)
    {
        using var factory = CreateFactory(new FakeChatClient([]));
        using var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/chat/stream", new ChatStreamRequest(message));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.NotNull(problem);
        Assert.True(problem.Errors.ContainsKey("message"));
    }

    [Fact]
    public async Task Post_stream_body_without_message_returns_validation_problem()
    {
        using var factory = CreateFactory(new FakeChatClient([]));
        using var client = factory.CreateClient();

        var response = await client.PostAsync(
            "/api/chat/stream",
            new StringContent("{}", Encoding.UTF8, "application/json"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.NotNull(problem);
        Assert.True(problem.Errors.ContainsKey("message"));
    }

    [Fact]
    public async Task Post_stream_malformed_json_returns_400()
    {
        using var factory = CreateFactory(new FakeChatClient([]));
        using var client = factory.CreateClient();

        var response = await client.PostAsync(
            "/api/chat/stream",
            new StringContent("{", Encoding.UTF8, "application/json"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    private static WebApplicationFactory<Program> CreateFactory(IChatClient chatClient) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder.ConfigureServices(services =>
            {
                // Match production behavior: malformed requests become 400 instead of throwing.
                services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = false);
                services.RemoveAll<IChatClient>();
                services.AddSingleton(chatClient);
            }));
}
