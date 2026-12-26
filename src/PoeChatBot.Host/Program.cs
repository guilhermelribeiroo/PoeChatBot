using PoeChatBot.BuildingBlocks.Ai;
using PoeChatBot.Modules.Chat;

const string WebDevCors = "web-dev";

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddProblemDetails();
builder.Services.AddHealthChecks();
builder.Services.AddAiChatClient(builder.Configuration);
builder.Services.AddChatModule(builder.Configuration);

if (builder.Environment.IsDevelopment())
{
    builder.Services.AddCors(options =>
        options.AddPolicy(WebDevCors, policy =>
            policy.WithOrigins("http://localhost:5173")
                  .AllowAnyHeader()
                  .AllowAnyMethod()));
}

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();

if (app.Environment.IsDevelopment())
{
    app.UseCors(WebDevCors);
}

app.MapHealthChecks("/health");
app.MapChatEndpoints();

app.Run();

// Required so integration tests can use WebApplicationFactory<Program>.
public partial class Program
{
}
