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
    globalThis.canvas = {tokens: {get: id => id === hero.id ? hero : undefined}};
    const nodes = [{distTraveled: 0, distToDest: 4}, {distTraveled: 2, distToDest: 2}];
    const path = {
        path: nodes, cost: 2,
        terminus: nodes[1]
    };
    const mook = Object.assign(Object.create(Mook.prototype), {
        _mookModel: model, _token: model.token, _pathManager: {path: () => path},
        _pointFactory: {segmentFromToken: () => ({})},
        _plan: [], _time: 6, _visibleTargets: [hero], _targetedTokens: [],
        degreesToTarget: () => 0, releaseControl() {},
        utility: {
            clearHighlights() {}, highlightPoints() {}, losCenter: () => true,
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

test('a crossbow needs a clear shot even with vision disabled', async () => {
    const target = {id: 'hero', setTarget() {}, document: {getVisibilityTestPoints: () => [{x: 500, y: 50}]}};
    globalThis.canvas = {tokens: {get: id => id === target.id ? target : undefined}};
    let attacks = 0;
    const model = modelFor(weapon('Light Crossbow', {value: 80}, {
        actionType: 'rwak', canUse: true, range: {},
        use: async () => ({}), rollAttack: async () => { attacks++; return [{}]; }
    }));
    assert.ok(!model.hasVision);
    model.token.document = {getVisibilityTestPoints: ({x, y}) => [{x: x + 50, y: y + 50}]};
    const origin = {point: {px: 100, py: 100}};
    const opening = {point: {px: 200, py: 200}};
    const targetSegment = {point: {px: 500, py: 50}};

    for (const [wall, closesAfterPlanning, expectedAttacks] of [[true, false, 0], [false, false, 1], [false, true, 0]]) {
        model.startTurn();
        attacks = 0;
        let current = origin;
        let blocked = wall;
        const start = {originSeg: origin, distToDest: 4, distTraveled: 0};
        const end = {originSeg: opening, distToDest: 3, distTraveled: 1, prev: start};
        const path = {path: [start, end], length: 2, cost: 4, terminus: end};
        const mook = Object.assign(Object.create(Mook.prototype), {
            _mookModel: model, _token: model.token, _pathManager: {path: () => path},
            _pointFactory: {segmentFromToken: token => token === model.token ? current : targetSegment},
            _plan: [], _time: 6, _visibleTargets: [target], _targetedTokens: [],
            degreesToTarget: () => 0, releaseControl() {},
            utility: {
                clearHighlights() {}, highlightPoints() {},
                losCenter: () => false,
                testCollision: from => from.x !== 250 || blocked,
                async traverse(_range, _rotateDelay, _moveDelay, followRoute) {
                    assert.equal(followRoute, true);
                    current = this.path.terminus.originSeg;
                    blocked ||= closesAfterPlanning;
                    return true;
                }
            }
        });

        mook.planTurn();
        assert.equal(mook.plan.some(action => action.actionType === ActionType.ATTACK), !wall);
        assert.equal(mook.plan.find(action => action.actionType === ActionType.TRAVERSE).cost, 1);
        await mook.act();
        assert.equal(attacks, expectedAttacks);
    }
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
