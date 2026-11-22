/**
 * 构建完成标记。
 * DBX 开发宿主在 watch 模式下，只有检测到独立一行的 DBX_UI_BUILD_SUCCESS 才会重载 UI。
 * 注意：不要在失败路径或无条件的退出钩子里输出该标记。
 */
if (process.argv.includes('--watch') || process.env.DBX_WATCH === '1') {
  process.stdout.write('DBX_UI_BUILD_SUCCESS\n')
}
