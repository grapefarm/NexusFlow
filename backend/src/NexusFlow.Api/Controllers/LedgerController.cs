using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Services;

namespace NexusFlow.Api.Controllers;

[Authorize(Roles = "ADMIN,FINANCE")]
[ApiController]
[Route("api/[controller]")]
public class LedgerController : ControllerBase
{
    private readonly LedgerService _ledgerService;

    public LedgerController(LedgerService ledgerService)
    {
        _ledgerService = ledgerService;
    }

    [HttpGet("accounts")]
    public async Task<IActionResult> GetAccounts()
    {
        return Ok(await _ledgerService.GetAccountOptionsAsync());
    }

    [HttpPost("query")]
    public async Task<ActionResult<LedgerReportResponse>> Query([FromBody] LedgerQueryRequest req)
    {
        var acceptLang = Request.Headers.AcceptLanguage.ToString();
        return Ok(await _ledgerService.QueryLedgerAsync(req, acceptLang));
    }

    [HttpPost("export")]
    public async Task<IActionResult> Export([FromBody] LedgerQueryRequest req)
    {
        var acceptLang = Request.Headers.AcceptLanguage.ToString();
        var bytes = await _ledgerService.ExportExcelAsync(req, acceptLang);
        var fileName = $"NexusFlow_Ledger_{DateTime.UtcNow:yyyyMMdd_HHmm}.xlsx";
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName);
    }
}
