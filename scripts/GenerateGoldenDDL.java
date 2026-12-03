/*
 * SPDX-License-Identifier: GPL-3.0-only
 * SPDX-FileCopyrightText: 2026-Now https://jeesite.com | ThinkGem
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, version 3 of the License only.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see https://www.gnu.org/licenses/
 *
 * IMPORTANT: Under Section 4 and 5 of the GPL-3.0 License,
 * this copyright and license notice must be preserved in all copies
 * or substantial portions of the Software.
 */

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.insightech.er.db.DBManager;
import org.insightech.er.db.DBManagerFactory;
import org.insightech.er.editor.controller.command.settings.ChangeSettingsCommand;
import org.insightech.er.editor.model.ERDiagram;
import org.insightech.er.editor.model.dbexport.ddl.DDLCreator;
import org.insightech.er.editor.model.settings.Settings;
import org.insightech.er.editor.model.settings.export.ExportDDLSetting;
import org.insightech.er.editor.persistent.Persistent;

/**
 * 使用 ERMaster 原版 Java 导出链生成样本的 DDL 基线。
 * 参数一：fixtures 目录；参数二：SQL 输出目录；
 * 参数三（可选）：逗号分隔的样本名（不含 .erm），不传则自动发现全部样本。
 */
public class GenerateGoldenDDL {

    /** 逐样本、逐方言重新加载模型，避免数据库设置和排序影响后续导出。 */
    public static void main(String[] args) throws Exception {
        if (args.length < 2 || args.length > 3) {
            throw new IllegalArgumentException("用法：GenerateGoldenDDL <fixtures 目录> <输出目录> [样本名,样本名]");
        }

        Path fixtureDirectory = Path.of(args[0]);
        Path outputDirectory = Path.of(args[1]);
        List<String> databaseIds = DBManagerFactory.getAllDBList();
        List<String> fixtureNames = args.length == 3
            ? List.of(args[2].split(","))
            : listFixtures(fixtureDirectory);

        for (String fixtureName : fixtureNames) {
            for (String databaseId : databaseIds) {
                export(fixtureDirectory, outputDirectory, fixtureName, databaseId);
            }
            System.out.println("已导出 " + fixtureName + " 的 " + databaseIds.size() + " 份 DDL");
        }
    }

    /** 按文件名排序收集 fixtures 下的 .erm，跳过仅作模版的 template.erm。 */
    private static List<String> listFixtures(Path fixtureDirectory) throws Exception {
        try (Stream<Path> stream = Files.list(fixtureDirectory)) {
            return stream
                .map(path -> path.getFileName().toString())
                .filter(name -> name.endsWith(".erm") && !name.equals("template.erm"))
                .sorted()
                .collect(Collectors.toList());
        }
    }

    /** 对齐 ExportToDDLManager：克隆设置切换数据库，再拼接 Drop 与 Create DDL。 */
    private static void export(
        Path fixtureDirectory,
        Path outputDirectory,
        String fixtureName,
        String databaseId
    ) throws Exception {
        Path fixturePath = fixtureDirectory.resolve(fixtureName);
        ERDiagram diagram;
        try (InputStream input = Files.newInputStream(fixturePath)) {
            diagram = Persistent.getInstance().load(input, fixturePath.toFile());
        }

        ExportDDLSetting exportSetting = diagram.getDiagramContents().getSettings()
            .getExportSetting().getExportDDLSetting();
        DBManager dbManager = DBManagerFactory.getDBManager(databaseId);
        Settings settings = diagram.getDiagramContents().getSettings().clone();
        settings.setDatabase(dbManager.getId());
        new ChangeSettingsCommand(diagram, settings, false).execute();

        DDLCreator creator = dbManager.getDDLCreator(diagram, exportSetting.getCategory(), true);
        creator.init(exportSetting.getEnvironment(), exportSetting.getDdlTarget(), ExportDDLSetting.LF);
        String sql = creator.getDropDDL(diagram) + creator.getCreateDDL(diagram);

        String fixtureSlug = fixtureName.substring(0, fixtureName.length() - ".erm".length());
        Path outputPath = outputDirectory.resolve(fixtureSlug).resolve(slug(databaseId) + ".sql");
        Files.createDirectories(outputPath.getParent());
        Files.write(outputPath, sql.getBytes(StandardCharsets.UTF_8));
    }

    /** 方言 ID 转为与方言 profiles 一致的稳定文件名片段。 */
    private static String slug(String value) {
        return value.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
    }
}
