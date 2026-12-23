using PoeChatBot.BuildingBlocks.Ai;
using PoeChatBot.Modules.Chat;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddProblemDetails();
builder.Services.AddHealthChecks();
builder.Services.AddAiChatClient(builder.Configuration);
builder.Services.AddChatModule(builder.Configuration);

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();

app.MapHealthChecks("/health");
app.MapChatEndpoints();

app.Run();

// Required so integration tests can use WebApplicationFactory<Program>.
public partial class Program
{
}
