/**
 * CLI 参数解析
 */

function parseArgs(rawArgs = process.argv.slice(2)) {
  const args = [...rawArgs]
  const flags = {}
  const positional = []

  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a.startsWith('--')) {
      if (a.includes('=')) {
        const [k, v] = a.slice(2).split('=')
        flags[k] = v
      } else {
        flags[a.slice(2)] = true
      }
    } else if (a.startsWith('-') && a.length === 2) {
      flags[a.slice(1)] = args[i + 1] || true
      if (args[i + 1] && !args[i + 1].startsWith('-')) i++
    } else if (!a.startsWith('-')) {
      positional.push(a)
    }
  }

  return { flags, positional }
}

function hasFlag(flags, ...names) {
  return names.some(n => flags[n])
}

function getFlag(flags, ...names) {
  for (const n of names) {
    if (flags[n] && flags[n] !== true) return flags[n]
    if (flags[n] === true) return true
  }
  return null
}

module.exports = { parseArgs, hasFlag, getFlag }
