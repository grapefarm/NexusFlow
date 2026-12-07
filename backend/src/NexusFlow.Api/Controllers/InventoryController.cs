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

    [HttpGet("balances")]
    public async Task<ActionResult<List<InventoryBalanceDto>>> GetBalances()
    {
        return Ok(await _inventoryService.GetBalancesAsync());
    }

    [HttpGet("items/{itemId:int}/transactions")]
    public async Task<ActionResult<List<InventoryTransactionDto>>> GetItemTransactions(int itemId)
    {
        return Ok(await _inventoryService.GetTransactionsByItemAsync(itemId));
    }
}
