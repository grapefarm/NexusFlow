using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;
using NexusFlow.Api.Infrastructure.Auth;
using NexusFlow.Api.Infrastructure.Config;
using NexusFlow.Api.Infrastructure.Data;
using NexusFlow.Api.Infrastructure.Observability;
using NexusFlow.Api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<AuditSaveChangesInterceptor>();
builder.Services.AddSingleton<JwtKeyProvider>();
builder.Services.AddSingleton<JwtTokenService>();

builder.Services.AddDbContext<NexusFlowDbContext>((sp, options) =>
{
    var provider = builder.Configuration["DatabaseProvider"] ?? "Sqlite";
    var connStr = builder.Configuration.GetConnectionString("DefaultConnection");

    if (provider.Equals("PostgreSQL", StringComparison.OrdinalIgnoreCase))
    {
        options.UseNpgsql(connStr);
    }
    else
    {
        options.UseSqlite(connStr ?? "Data Source=nexusflow.db");
    }

    options.AddInterceptors(sp.GetRequiredService<AuditSaveChangesInterceptor>());
});

builder.Services.Configure<AutoPostingAccountingOptions>(
    builder.Configuration.GetSection(AutoPostingAccountingOptions.SectionName));
builder.Services.AddScoped<IDocumentNumberService, DocumentNumberService>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<ILedgerPostingService, LedgerPostingService>();
builder.Services.AddScoped<BomService>();
builder.Services.AddScoped<InventoryService>();
builder.Services.AddScoped<LedgerService>();

var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "NexusFlow.Api";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "NexusFlow.Web";

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer();

builder.Services.AddSingleton<IConfigureOptions<JwtBearerOptions>>(sp =>
{
    var keyProvider = sp.GetRequiredService<JwtKeyProvider>();
    return new ConfigureNamedOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtIssuer,
            ValidAudience = jwtAudience,
            IssuerSigningKey = new SymmetricSecurityKey(keyProvider.GetSigningKeyBytes())
        };
    });
});

builder.Services.AddAuthorization();
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? new[] { "http://localhost:5175", "http://127.0.0.1:5175", "http://localhost:8080", "http://127.0.0.1:8080" };
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.WithOrigins(allowedOrigins).AllowAnyHeader().AllowAnyMethod();
    });
});

builder.Services.AddControllers();
builder.Services.AddHealthChecks()
    .AddCheck<DatabaseHealthCheck>("database");
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "NexusFlow Enterprise Portal API", Version = "v1" });
    var xmlFile = $"{System.Reflection.Assembly.GetExecutingAssembly().GetName().Name}.xml";
    var xmlPath = Path.Combine(AppContext.BaseDirectory, xmlFile);
    if (File.Exists(xmlPath))
    {
        c.IncludeXmlComments(xmlPath);
    }
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header
    });
    c.AddSecurityRequirement(document => new OpenApiSecurityRequirement
    {
        [new OpenApiSecuritySchemeReference("Bearer", document)] = []
    });
});

var app = builder.Build();

try
{
    CompanyTimeZoneProvider.Resolve(app.Configuration);
}
catch (Exception ex) when (ex is TimeZoneNotFoundException or InvalidTimeZoneException or ArgumentException)
{
    app.Logger.LogCritical("Invalid Company:TimeZone configuration: {Message}", ex.Message);
    Environment.ExitCode = 1;
    return;
}

if (!app.Environment.IsDevelopment())
{
    try
    {
        app.Services.GetRequiredService<JwtKeyProvider>().GetSigningKeyBytes();
    }
    catch (InvalidOperationException ex)
    {
        app.Logger.LogCritical("{Message}", ex.Message);
        Environment.ExitCode = 1;
        return;
    }
}

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<NexusFlowDbContext>();
    var allowRecreateSqlite = app.Environment.IsDevelopment()
        || app.Configuration.GetValue<bool>("Database:RecreateSqliteOnSchemaMismatch");
    try
    {
        await DatabaseInitializer.EnsureSchemaAsync(db, allowRecreateSqlite, app.Logger);
        var timeProvider = scope.ServiceProvider.GetRequiredService<TimeProvider>();
        var companyTz = CompanyTimeZoneProvider.Resolve(app.Configuration);
        await DataSeeder.SeedAsync(db, timeProvider, companyTz);

        var autoPostingOpts = scope.ServiceProvider.GetRequiredService<IOptions<AutoPostingAccountingOptions>>().Value;
        var requiredAccounts = autoPostingOpts.AllRequiredAccounts();
        if (requiredAccounts.Count < 4)
        {
            throw new InvalidOperationException("Accounting:AutoPosting must configure distinct non-empty accounts for WIP, RawMaterial, SubAssembly, and Finished.");
        }

        var existingAccounts = await db.LedgerAccounts
            .AsNoTracking()
            .Where(a => requiredAccounts.Contains(a.AccountNo))
            .Select(a => a.AccountNo)
            .ToListAsync();
        var missingAccount = requiredAccounts.FirstOrDefault(a => !existingAccounts.Contains(a, StringComparer.OrdinalIgnoreCase));
        if (missingAccount is not null)
        {
            throw new InvalidOperationException($"Accounting:AutoPosting references missing GL account '{missingAccount}' in LedgerAccounts.");
        }
    }
    catch (InvalidOperationException ex)
    {
        app.Logger.LogCritical("{Message}", ex.Message);
        Environment.ExitCode = 1;
        return;
    }
}

var enableSwagger = app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("EnableSwagger");
if (enableSwagger)
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
if (!app.Environment.IsDevelopment())
{
    app.UseDefaultFiles();
    app.UseStaticFiles();
}
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapHealthChecks("/health", new HealthCheckOptions
{
    ResponseWriter = HealthMetadataProvider.WriteHealthResponseAsync
}).AllowAnonymous();
app.MapFallback("/api/{**slug}", (HttpContext ctx) =>
    Results.NotFound(new { code = "API_NOT_FOUND", message = $"Endpoint '{ctx.Request.Path}' not found." }));
app.MapFallback("/health/{**slug}", () => Results.NotFound());
app.MapFallback("/swagger/{**slug}", () => Results.NotFound());
if (!app.Environment.IsDevelopment())
{
    app.MapFallbackToFile("index.html");
}

app.Run();

public partial class Program { }
