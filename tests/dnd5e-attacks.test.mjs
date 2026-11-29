import assert from 'node:assert/strict';
import test from 'node:test';

const settings = {
    MookType: 'EAGER_BEAVER', MookInitiative: 'DO_NOTHING',
    UseMele: true, UseRanged: true, StandardMeleTileRange: 1, StandardRangedTileRange: 12,
    SkipActionConfirmation: true, DisableRotation: true
};
globalThis.game = {
    system: {id: 'dnd5e'}, modules: new Map(), settings: {get: (_module, key) => settings[key]},
    scenes: {active: {grid: {distance: 5}}}
};
globalThis.Hooks = {on() {}, once() {}};

const { Mook } = await import('../scripts/mook.js');
const { ActionType, MookModel } = await import('../scripts/mookModel.js');

function modelFor(...weapons) {
    const token = {id: 'npc', actor: {itemTypes: {weapon: weapons}}};
    const model = MookModel.getMookModel(token);
    model.startTurn();
    return model;
}

function weapon(name, range, ...activities) {
    return {name, system: {range, activities: {getByType: type => type === 'attack' ? activities : []}}};
}

test('a 5e mook moves into weapon reach and waits for the targeted attack to finish', async () => {
    const events = [];
    const hero = {id: 'hero', setTarget: active => events.push(active ? 'target' : 'clear')};
    const attack = {
        actionType: 'mwak', canUse: true, range: {},
        async use(config, dialog) {
            assert.deepEqual([config, dialog], [{subsequentActions: false}, {configure: false}]);
            events.push('use');
            return {message: {id: 'damage-card'}};
        },
        async rollAttack(_config, dialog, message) {
            assert.deepEqual(dialog, {configure: false});
            assert.equal(message.data.system.origin, 'damage-card');
            await new Promise(resolve => setImmediate(resolve));
            events.push('roll');
            return [{}];
        }
    };
    const model = modelFor(weapon('Rend', {reach: 10}, attack));
    const nodes = [{distTraveled: 0, distToDest: 4}, {distTraveled: 2, distToDest: 2}];
    const path = {
        path: nodes, cost: 2,
        nodesWithin: range => nodes[1].distToDest <= range ? nodes : []
    };
    const mook = Object.assign(Object.create(Mook.prototype), {
        _mookModel: model, _token: model.token, _pathManager: {path: () => path},
        _pointFactory: {segmentFromToken: () => ({})},
        _plan: [], _time: 6, _visibleTargets: [hero], _targetedTokens: [],
        degreesToTarget: () => 0, releaseControl() {},
        utility: {
            clearHighlights() {}, highlightPoints() {},
            async traverse(range) {
                assert.equal(range, 2);
                events.push('move');
                return true;
            }
        }
    });

    mook.planTurn();
    assert.equal(mook.plan.find(action => action.actionType === ActionType.ATTACK).data.target, hero);
    await mook.act();
    assert.deepEqual(events, ['target', 'move', 'use', 'roll', 'clear']);
    assert.equal(model.canAttack, false);
});

test('ranged attacks use the matching usable activity and its range override', () => {
    const disabled = {actionType: 'rwak', canUse: false, range: {}};
    const melee = {actionType: 'mwak', canUse: true, range: {}};
    const ranged = {actionType: 'rwak', canUse: true, range: {override: true, value: '30'}};
    const model = modelFor(weapon('Javelin', {reach: 5, value: 20}, disabled, melee, ranged));

    assert.equal(model.meleAttackAction().data.activity, melee);
    assert.equal(model.rangedAttackAction().data.activity, ranged);
    assert.equal(model.meleRange, 1);
    assert.equal(model.rangedRange, 6);
});

test('a canceled attack roll stops automation without consuming a mook attack action', async () => {
    const model = modelFor(weapon('Club', {reach: 5}, {
        actionType: 'mwak', canUse: true, range: {},
        use: async () => ({}), rollAttack: async () => null
    }));

    await assert.rejects(model.attack(model.meleAttackAction()), /attack roll was canceled/);
    assert.equal(model.canAttack, true);
});
