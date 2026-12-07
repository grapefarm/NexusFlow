using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Services;

namespace NexusFlow.Api.Controllers;

[Authorize(Roles = "ADMIN,PLANNER")]
[ApiController]
[Route("api/[controller]")]
public class InventoryController : ControllerBase
{
    private readonly InventoryService _inventoryService;

    public InventoryController(InventoryService inventoryService)
    {
        _inventoryService = inventoryService;
    }

    /// <summary>List current on-hand inventory balances across all items.</summary>
    [HttpGet("balances")]
    [ProducesResponseType(typeof(List<InventoryBalanceDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<List<InventoryBalanceDto>>> GetBalances()
    {
        return Ok(await _inventoryService.GetBalancesAsync());
    }

    /// <summary>List immutable inventory transaction history for a specific item.</summary>
    [HttpGet("items/{itemId:int}/transactions")]
    [ProducesResponseType(typeof(List<InventoryTransactionDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<List<InventoryTransactionDto>>> GetItemTransactions(int itemId)
    {
        return Ok(await _inventoryService.GetTransactionsByItemAsync(itemId));
    }
}
