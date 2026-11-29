// Encounters may be unlinked; v14 records the scene on each combatant.
export function combatAppliesToScene(combat) {
    return !!(canvas.ready && canvas.scene && combat
        && (!combat.scene || combat.scene.id === canvas.scene.id));
}

export function getCombatantToken(combatant) {
    if (!combatant || !combatAppliesToScene(combatant.parent)) return undefined;
    const sceneId = combatant.sceneId ?? combatant.parent.scene?.id;
    if (sceneId && sceneId !== canvas.scene.id) return undefined;
    return canvas.tokens.get(combatant.tokenId);
}
