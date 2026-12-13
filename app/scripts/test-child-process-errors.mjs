import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const source = await readFile(new URL('../src/main/crashHandler.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
})
const require = createRequire(import.meta.url)
const tick = () => new Promise((resolve) => setImmediate(resolve))
const network = {
  type: 'Utility',
  reason: 'killed',
  exitCode: 15,
  serviceName: 'network.mojom.NetworkService',
  name: 'Network Service'
}
const audio = { ...network, serviceName: 'audio.mojom.AudioService', name: 'Audio Service' }

async function setup(t, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'nitorelsurf-child-test-'))
  const logPath = join(directory, 'child-process-exits.jsonl')
  const app = new EventEmitter()
  app.getPath = (name) => {
    assert.equal(name, 'logs')
    return directory
  }
  app.getVersion = () => '0.0.1-test'
  const processStub = new EventEmitter()
  Object.assign(processStub, {
    versions: { electron: 'test', chrome: 'test' },
    pid: 123,
    platform: 'linux'
  })
  const dialogs = []
  const warnings = []
  const pending = []
  const dialog = {
    showMessageBox: (_window, message) => {
      dialogs.push(message)
      return new Promise((resolve, reject) => pending.push({ resolve, reject }))
    }
  }
  const module = { exports: {} }
  const scopedRequire = (name) => {
    if (name === 'electron') return { app, dialog }
    if (name === '@deta/utils')
      return {
        useLogScope: () => ({ error() {}, warn: (...args) => warnings.push(args) })
      }
    if (name === 'fs/promises' && options.failWrites)
      return {
        ...require(name),
        mkdir: async () => {
          throw new Error('test disk unavailable')
        }
      }
    return require(name)
  }
  const run = vm.runInNewContext('(function(require, module, exports) {' + outputText + '\n})', {
    process: processStub,
    Buffer
  })
  run(scopedRequire, module, module.exports)
  const handler = module.exports.CrashHandler.getInstance()
  handler.initialize({ isDestroyed: () => !!options.destroyed, webContents: { id: 1 } })
  const emit = (details) => app.emit('child-process-gone', {}, details)
  const records = async () => {
    await handler.childLogWrites
    return (await readFile(logPath, 'utf8')).trim().split('\n').map(JSON.parse)
  }
  t.after(async () => {
    for (const dialog of pending) dialog.resolve({ response: 0 })
    await handler.childLogWrites
    await rm(directory, { recursive: true, force: true })
  })
  return { app, emit, dialogs, pending, records, logPath, handler, warnings }
}

test('simultaneous network and audio SIGTERMs produce one dialog and two persistent records', async (t) => {
  const state = await setup(t)
  state.emit(network)
  state.emit(audio)
  assert.equal(state.dialogs.length, 1)
  const records = await state.records()
  assert.deepEqual(
    records.map((record) => record.serviceName),
    [network.serviceName, audio.serviceName]
  )
  assert.equal(records[0].quitting, false)
  assert.equal(records[0].exitCode, 15)
  assert.equal(records[0].appVersion, '0.0.1-test')
  assert.match(state.dialogs[0].detail, /Tanılama günlüğü:/)
  assert.equal(Object.hasOwn(records[0], 'url'), false)
})

test('clean exits do not create a dialog or diagnostic file', async (t) => {
  const state = await setup(t)
  state.emit({ ...network, reason: 'clean-exit', exitCode: 0 })
  assert.equal(state.dialogs.length, 0)
  await assert.rejects(readFile(state.logPath), { code: 'ENOENT' })
})

test('shutdown exits are recorded without displaying dialogs', async (t) => {
  const state = await setup(t)
  state.app.emit('before-quit')
  state.emit(network)
  assert.equal(state.dialogs.length, 0)
  assert.equal((await state.records())[0].quitting, true)
})

test('destroyed windows do not receive dialogs but the exit is recorded', async (t) => {
  const state = await setup(t, { destroyed: true })
  state.emit(audio)
  assert.equal(state.dialogs.length, 0)
  assert.equal((await state.records()).length, 1)
})

test('a later runtime failure remains visible after the previous dialog is dismissed', async (t) => {
  const state = await setup(t)
  state.emit(network)
  state.pending[0].resolve({ response: 0 })
  await tick()
  state.emit(audio)
  assert.equal(state.dialogs.length, 2)
  assert.equal((await state.records()).length, 2)
})

test('a rejected native dialog releases the guard and does not cause an unhandled rejection', async (t) => {
  const state = await setup(t)
  state.emit(network)
  state.pending[0].reject(new Error('window closed'))
  await tick()
  state.emit(audio)
  assert.equal(state.dialogs.length, 2)
  assert.equal(state.warnings.length, 1)
})

test('log rotation is serialized across simultaneous exits and retains one backup', async (t) => {
  const state = await setup(t)
  const previous = 'x'.repeat(512 * 1024)
  await writeFile(state.logPath, previous)
  state.emit(network)
  state.emit(audio)
  assert.equal((await state.records()).length, 2)
  assert.equal(await readFile(`${state.logPath}.1`, 'utf8'), previous)
})

test('diagnostic write errors do not suppress runtime alerts or reject the logging queue', async (t) => {
  const state = await setup(t, { failWrites: true })
  state.emit(network)
  state.emit(audio)
  await state.handler.childLogWrites
  assert.equal(state.dialogs.length, 1)
  assert.equal(state.warnings.length, 2)
})

test('actual crashes and out-of-memory exits remain visible', async (t) => {
  for (const reason of ['crashed', 'oom', 'launch-failed']) {
    await t.test(reason, async (t) => {
      const state = await setup(t)
      state.emit({ ...network, reason })
      assert.equal(state.dialogs.length, 1)
      assert.equal((await state.records())[0].reason, reason)
    })
  }
})
