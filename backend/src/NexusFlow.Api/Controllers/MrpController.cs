using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Services;

namespace NexusFlow.Api.Controllers;

[Authorize(Roles = "ADMIN,PLANNER")]
[ApiController]
[Route("api/[controller]")]
public class MrpController : ControllerBase
{
    private readonly BomService _bomService;

    public MrpController(BomService bomService)
    {
        _bomService = bomService;
    }

    [HttpPost("shortage")]
    public async Task<ActionResult<MrpShortageResponse>> CalculateShortage([FromBody] MrpShortageRequest req)
    {
        var result = await _bomService.CalculateMrpShortageAsync(req.WorkOrderIds);
        return result.StatusCode switch
        {
            200 => Ok(result.Response),
            400 => BadRequest(new { code = result.ErrorCode, message = result.ErrorMessage, details = result.Details }),
            409 => Conflict(new { code = result.ErrorCode, message = result.ErrorMessage }),
            _ => StatusCode(result.StatusCode, new { code = result.ErrorCode, message = result.ErrorMessage })
        };
    }
}
