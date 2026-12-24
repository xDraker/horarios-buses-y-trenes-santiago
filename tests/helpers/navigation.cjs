const groups={daily:'horarios',po:'horarios',last:'horarios',bus:'horarios',sheets:'tablas',redts:'tablas'};
// Navigate through the same visible controls a passenger uses.
async function selectMode(page,mode){
  const target=page.locator('.mode-button[data-mode="'+mode+'"]');
  if(groups[mode]&&!(await target.isVisible())){
    await page.locator('[data-nav-group="'+groups[mode]+'"]').click();
  }
  await target.click();
}
module.exports={selectMode};
