using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.AI;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using PoeChatBot.Modules.Chat.Contracts;
using PoeChatBot.Modules.Chat.Features.ChatStream;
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
        Assert.Equal(1, CountEvent(body, "done"));
        Assert.Equal(0, CountEvent(body, "error"));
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

    [Fact]
    public void MaxMessageLength_is_4000()
    {
        Assert.Equal(4000, ChatStreamEndpoint.MaxMessageLength);
    }

    [Fact]
    public async Task Post_stream_message_at_limit_is_accepted()
    {
        var fake = new FakeChatClient(["ok"]);
        using var factory = CreateFactory(fake);
        using var client = factory.CreateClient();
        var message = new string('a', ChatStreamEndpoint.MaxMessageLength);

        var response = await client.PostAsJsonAsync("/api/chat/stream", new ChatStreamRequest(message));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/event-stream", response.Content.Headers.ContentType?.MediaType);
        Assert.Single(fake.ReceivedMessages);
    }

    [Fact]
    public async Task Post_stream_message_over_limit_returns_validation_problem_without_calling_model()
    {
        var fake = new FakeChatClient(["ok"]);
        using var factory = CreateFactory(fake);
        using var client = factory.CreateClient();
        var message = new string('a', ChatStreamEndpoint.MaxMessageLength + 1);

        var response = await client.PostAsJsonAsync("/api/chat/stream", new ChatStreamRequest(message));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.NotNull(problem);
        Assert.True(problem.Errors.ContainsKey("message"));
        Assert.Contains("4000", problem.Errors["message"].Single());
        Assert.Empty(fake.ReceivedMessages);
    }

    [Fact]
    public async Task Post_stream_mid_stream_failure_emits_error_event_without_internal_details()
    {
        var fake = new FakeChatClient(["partial"], new InvalidOperationException("boom-secret"));
        using var factory = CreateFactory(fake);
        using var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/chat/stream", new ChatStreamRequest("hi"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/event-stream", response.Content.Headers.ContentType?.MediaType);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("event: delta", body);
        Assert.Contains("data: partial", body);
        Assert.Equal(1, CountEvent(body, "error"));
        Assert.Equal(0, CountEvent(body, "done"));
        Assert.Contains($"data: {ChatStreamHandler.GenericErrorMessage}", body);
        Assert.DoesNotContain("boom-secret", body);
        Assert.DoesNotContain(nameof(InvalidOperationException), body);
    }

    [Fact]
    public async Task Post_stream_unhandled_exception_returns_problem_details_500_without_internal_details()
    {
        const string secret = "secret-marker-7f3a";
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment(Environments.Production);
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IChatClient>();
                services.AddSingleton<IChatClient>(_ => throw new InvalidOperationException(secret));
            });
        });
        using var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/chat/stream", new ChatStreamRequest("hi"));

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var body = await response.Content.ReadAsStringAsync();
        var problem = JsonSerializer.Deserialize<ProblemDetails>(
            body,
            new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert.NotNull(problem);
        Assert.Equal(500, problem.Status);
        Assert.DoesNotContain(secret, body);
        Assert.DoesNotContain(nameof(InvalidOperationException), body);
        Assert.DoesNotContain("ChatStreamEndpoint", body);
        Assert.DoesNotContain("   at ", body);
    }

    private static int CountEvent(string body, string eventType) =>
        body.Split($"event: {eventType}").Length - 1;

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
