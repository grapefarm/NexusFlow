using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexusFlow.Api.Domain.Entities;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Services;

namespace NexusFlow.Api.Controllers;

[Authorize(Roles = "ADMIN,PLANNER")]
[ApiController]
[Route("api/[controller]")]
public class BomController : ControllerBase
{
    private readonly BomService _bomService;

    public BomController(BomService bomService)
    {
        _bomService = bomService;
    }

    [HttpGet("items")]
    public async Task<ActionResult<List<BomItemDto>>> GetFinishedItems()
    {
        var items = await _bomService.GetFinishedItemsAsync();
        return Ok(items);
    }

    /// <summary>Compute rolled-up standard cost for a BOM item (SubAssembly/Finished rolled up recursively; RawMaterial uses UnitCost).</summary>
    [HttpGet("items/{id:int}/standard-cost")]
    [ProducesResponseType(typeof(BomItemStandardCostDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status409Conflict)]
    public async Task<ActionResult<BomItemStandardCostDto>> GetItemStandardCost(int id)
    {
        try
        {
            var result = await _bomService.GetItemStandardCostAsync(id);
            if (result is null) return NotFound();
            return Ok(result);
        }
        catch (InvalidOperationException ex)
        {
            return Conflict(new { code = "BOM_CYCLE_DETECTED", message = ex.Message });
        }
    }

    [HttpGet("explode/{itemId:int}")]
    public async Task<ActionResult<BomExplosionResponse>> ExplodeBom(int itemId, [FromQuery] decimal qty = 100)
    {
        var result = await _bomService.ExplodeBomAsync(itemId, qty);
        if (result is null) return NotFound();
        return Ok(result);
    }

    [HttpGet("work-orders")]
    public async Task<ActionResult<List<WorkOrderDto>>> GetWorkOrders()
    {
        return Ok(await _bomService.GetWorkOrdersAsync());
    }

    /// <summary>Create a new Planned work order with atomic WO-yyyyMM-NNNN numbering.</summary>
    [HttpPost("work-orders")]
    [ProducesResponseType(typeof(WorkOrderDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ValidationProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status409Conflict)]
    public async Task<ActionResult<WorkOrderDto>> CreateWorkOrder([FromBody] CreateWorkOrderRequest req)
    {
        if (req.PlannedQty <= 0m || req.PlannedQty != Math.Truncate(req.PlannedQty))
        {
            ModelState.AddModelError(nameof(req.PlannedQty), "PlannedQty must be a positive whole number.");
            return ValidationProblem(ModelState);
        }

        try
        {
            var created = await _bomService.CreateWorkOrderAsync(req);
            return Ok(created);
        }
        catch (DocumentNumberConflictException ex)
        {
            return Conflict(new { code = "DOC_NUMBER_CONFLICT", message = ex.Message });
        }
    }

    [HttpPatch("work-orders/{id:int}/release")]
    public Task<ActionResult<WorkOrderDto>> ReleaseWorkOrder(int id)
        => TransitionAsync(id, WorkOrderStatus.Released);

    [HttpPatch("work-orders/{id:int}/cancel")]
    public Task<ActionResult<WorkOrderDto>> CancelWorkOrder(int id)
        => TransitionAsync(id, WorkOrderStatus.Cancelled);

    [HttpPatch("work-orders/{id:int}/close")]
    public Task<ActionResult<WorkOrderDto>> CloseWorkOrder(int id)
        => TransitionAsync(id, WorkOrderStatus.Closed);

    /// <summary>Issue required materials for a work order (ISS-yyyyMM-NNNN) and auto-post balanced GL journal voucher (JV-yyyyMM-NNNN).</summary>
    /// <remarks>Returns 409 with <c>INV_INSUFFICIENT_STOCK</c>, <c>GL_COST_MISSING</c>, <c>BOM_CYCLE_DETECTED</c>, <c>WO_ALREADY_FULLY_ISSUED</c>, or <c>DOC_NUMBER_CONFLICT</c>.</remarks>
    [HttpPost("work-orders/{id:int}/issue")]
    [ProducesResponseType(typeof(WorkOrderDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status409Conflict)]
    public async Task<ActionResult<WorkOrderDto>> IssueWorkOrder(int id)
        => ToActionResult(await _bomService.IssueWorkOrderAsync(id));

    /// <summary>Record finished-goods completion (RCV-yyyyMM-NNNN) and auto-post WIP-to-FG GL journal voucher (JV-yyyyMM-NNNN).</summary>
    /// <remarks>Returns 400 (<c>INVALID_QTY</c>) or 409 (<c>WO_OVER_COMPLETION</c>, <c>GL_COST_MISSING</c>, <c>BOM_CYCLE_DETECTED</c>, <c>DOC_NUMBER_CONFLICT</c>).</remarks>
    [HttpPost("work-orders/{id:int}/complete")]
    [ProducesResponseType(typeof(WorkOrderDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ValidationProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status409Conflict)]
    public async Task<ActionResult<WorkOrderDto>> CompleteWorkOrder(int id, [FromBody] CompleteWorkOrderRequest req)
        => ToActionResult(await _bomService.CompleteWorkOrderAsync(id, req.Qty));

    private ActionResult<WorkOrderDto> ToActionResult(BomService.WorkOrderActionResult result)
    {
        if (result.StatusCode == 400)
        {
            ModelState.AddModelError(
                nameof(CompleteWorkOrderRequest.Qty),
                result.ErrorMessage ?? "Completed quantity must be a positive whole number.");
            return ValidationProblem(ModelState);
        }

        return result.StatusCode switch
        {
            200 => Ok(result.WorkOrder),
            404 => NotFound(),
            409 => Conflict(new { code = result.ErrorCode, message = result.ErrorMessage, details = result.Details }),
            _ => StatusCode(result.StatusCode, new { code = result.ErrorCode, message = result.ErrorMessage })
        };
    }

    private async Task<ActionResult<WorkOrderDto>> TransitionAsync(int id, string targetStatus)
    {
        var (updated, isInvalidTransition, errorMessage) = await _bomService.TransitionWorkOrderStatusAsync(id, targetStatus);
        if (isInvalidTransition)
            return Conflict(new { code = "WO_INVALID_TRANSITION", message = errorMessage });
        if (updated is null) return NotFound();
        return Ok(updated);
    }
}
