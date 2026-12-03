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

import java.io.IOException;
import java.lang.reflect.Array;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/**
 * 从 ERMaster 的已编译类中反射提取数据库方言数据。
 * 参数一：ERMaster 仓库根目录；参数二：profiles JSON 输出目录。
 */
public class DumpDialects {
    private static final String FACTORY_CLASS = "org.insightech.er.db.DBManagerFactory";
    private static final String MANAGER_CLASS = "org.insightech.er.db.DBManager";
    private static final String MANAGER_BASE_CLASS = "org.insightech.er.db.DBManagerBase";
    private static final String SQL_TYPE_CLASS = "org.insightech.er.db.sqltype.SqlType";

    /** 遍历工厂注册的全部方言，并为每个方言生成独立、可复现的 JSON 文件。 */
    public static void main(String[] args) throws Exception {
        if (args.length != 2) {
            throw new IllegalArgumentException("用法：DumpDialects <ERMaster 仓库目录> <输出目录>");
        }

        Path outputDirectory = Path.of(args[1]);
        Files.createDirectories(outputDirectory);

        Class<?> factoryClass = Class.forName(FACTORY_CLASS);
        Class<?> managerClass = Class.forName(MANAGER_CLASS);
        Class<?> managerBaseClass = Class.forName(MANAGER_BASE_CLASS);
        Class<?> sqlTypeClass = Class.forName(SQL_TYPE_CLASS);

        Method getAllDBList = factoryClass.getMethod("getAllDBList");
        Method getDBManager = factoryClass.getMethod("getDBManager", String.class);
        Method getAllSqlType = sqlTypeClass.getDeclaredMethod("getAllSqlType");
        getAllSqlType.setAccessible(true);

        @SuppressWarnings("unchecked")
        List<String> databaseIds = (List<String>) getAllDBList.invoke(null);
        @SuppressWarnings("unchecked")
        List<Object> sqlTypes = (List<Object>) getAllSqlType.invoke(null);

        List<Map<String, Object>> indexEntries = new ArrayList<Map<String, Object>>();
        for (String databaseId : databaseIds) {
            Object manager = getDBManager.invoke(null, databaseId);
            Map<String, Object> profile = createProfile(
                manager,
                databaseId,
                managerClass,
                managerBaseClass,
                sqlTypeClass,
                sqlTypes
            );
            String fileName = slug(databaseId) + ".json";
            Files.writeString(outputDirectory.resolve(fileName), toJson(profile), StandardCharsets.UTF_8);

            Map<String, Object> indexEntry = new LinkedHashMap<String, Object>();
            indexEntry.put("id", databaseId);
            indexEntry.put("file", fileName);
            indexEntries.add(indexEntry);
        }

        Map<String, Object> index = new LinkedHashMap<String, Object>();
        index.put("generator", "scripts/DumpDialects.java");
        index.put("dialects", indexEntries);
        Files.writeString(outputDirectory.resolve("index.json"), toJson(index), StandardCharsets.UTF_8);
        System.out.println("已从 ERMaster 导出 " + databaseIds.size() + " 个方言至 " + outputDirectory);
    }

    /** 提取单个方言的类型映射、保留字、DDL 支持项及连接元数据。 */
    private static Map<String, Object> createProfile(
        Object manager,
        String databaseId,
        Class<?> managerClass,
        Class<?> managerBaseClass,
        Class<?> sqlTypeClass,
        List<Object> sqlTypes
    ) throws Exception {
        Map<String, Object> profile = new LinkedHashMap<String, Object>();
        profile.put("id", databaseId);
        profile.put("managerClass", manager.getClass().getName());
        profile.put("defaultPort", invoke(manager, managerClass, "getDefaultPort"));
        profile.put("driverClassName", invoke(manager, managerClass, "getDriverClassName"));
        profile.put("needsUrlDatabaseName", invoke(manager, managerClass, "doesNeedURLDatabaseName"));
        profile.put("needsUrlServerName", invoke(manager, managerClass, "doesNeedURLServerName"));
        profile.put("currentTimeValues", arrayToList(invoke(manager, managerClass, "getCurrentTimeValue")));
        profile.put("foreignKeyRules", invoke(manager, managerClass, "getForeignKeyRuleList"));
        profile.put("systemSchemas", invoke(manager, managerClass, "getSystemSchemaList"));

        Object sequenceMaxValue = invoke(manager, managerClass, "getSequenceMaxValue");
        profile.put("sequenceMaxValue", sequenceMaxValue instanceof BigDecimal ? sequenceMaxValue.toString() : sequenceMaxValue);
        profile.put("supportItems", readSupportItems(manager, managerClass));
        profile.put("reservedWords", readReservedWords(manager, managerBaseClass));
        profile.put("types", readTypes(databaseId, sqlTypeClass, sqlTypes));
        profile.put("typeKeys", readTypeKeys(databaseId, sqlTypeClass));
        return profile;
    }

    /** 支持项名称同样从 DBManager 的 SUPPORT_* 常量反射获得，避免手工同步。 */
    private static Map<String, Object> readSupportItems(Object manager, Class<?> managerClass) throws Exception {
        Method isSupported = managerClass.getMethod("isSupported", int.class);
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        for (Field field : managerClass.getFields()) {
            if (!field.getName().startsWith("SUPPORT_") || field.getType() != int.class) {
                continue;
            }
            String name = field.getName().substring("SUPPORT_".length());
            result.put(name, isSupported.invoke(manager, field.getInt(null)));
        }
        return result;
    }

    /** 读取 DBManagerBase 已从 reserved_word.properties 加载的完整保留字集合。 */
    private static List<String> readReservedWords(Object manager, Class<?> managerBaseClass) throws Exception {
        Field field = managerBaseClass.getDeclaredField("reservedWords");
        field.setAccessible(true);
        @SuppressWarnings("unchecked")
        Set<String> words = (Set<String>) field.get(manager);
        return new ArrayList<String>(new TreeSet<String>(words));
    }

    /** 导出标准 SqlType 到当前数据库别名及格式化规则。 */
    private static List<Map<String, Object>> readTypes(
        String databaseId,
        Class<?> sqlTypeClass,
        List<Object> sqlTypes
    ) throws Exception {
        List<Map<String, Object>> result = new ArrayList<Map<String, Object>>();
        for (Object type : sqlTypes) {
            Map<String, Object> item = new LinkedHashMap<String, Object>();
            item.put("id", invoke(type, sqlTypeClass, "getId"));
            Class<?> javaClass = (Class<?>) invoke(type, sqlTypeClass, "getJavaClass");
            item.put("javaClass", javaClass.getName());
            item.put("needArgs", invoke(type, sqlTypeClass, "doesNeedArgs"));
            item.put("fullTextIndexable", invoke(type, sqlTypeClass, "isFullTextIndexable"));
            item.put("number", invoke(type, sqlTypeClass, "isNumber"));
            item.put("timestamp", invoke(type, sqlTypeClass, "isTimestamp"));
            item.put("alias", invoke(type, sqlTypeClass, "getAlias", new Class<?>[] { String.class }, databaseId));
            item.put("needLength", invoke(type, sqlTypeClass, "isNeedLength", new Class<?>[] { String.class }, databaseId));
            item.put("needDecimal", invoke(type, sqlTypeClass, "isNeedDecimal", new Class<?>[] { String.class }, databaseId));
            item.put("needCharSemantics", invoke(type, sqlTypeClass, "isNeedCharSemantics", new Class<?>[] { String.class }, databaseId));
            result.add(item);
        }
        return result;
    }

    /** 导出数据库别名 + 长度 + 小数位到标准 SqlType 的反查表。 */
    private static List<Map<String, Object>> readTypeKeys(String databaseId, Class<?> sqlTypeClass) throws Exception {
        Field mapField = sqlTypeClass.getDeclaredField("dbSqlTypeMap");
        mapField.setAccessible(true);
        @SuppressWarnings("unchecked")
        Map<String, Map<Object, Object>> allMaps = (Map<String, Map<Object, Object>>) mapField.get(null);
        Map<Object, Object> typeMap = allMaps.get(databaseId);

        Method getId = sqlTypeClass.getMethod("getId");
        Class<?> typeKeyClass = Class.forName(SQL_TYPE_CLASS + "$TypeKey");
        Field aliasField = typeKeyClass.getDeclaredField("alias");
        Field sizeField = typeKeyClass.getDeclaredField("size");
        Field decimalField = typeKeyClass.getDeclaredField("decimal");
        aliasField.setAccessible(true);
        sizeField.setAccessible(true);
        decimalField.setAccessible(true);

        List<Map<String, Object>> result = new ArrayList<Map<String, Object>>();
        for (Map.Entry<Object, Object> entry : typeMap.entrySet()) {
            Map<String, Object> item = new LinkedHashMap<String, Object>();
            item.put("alias", aliasField.get(entry.getKey()));
            item.put("size", sizeField.get(entry.getKey()));
            item.put("decimal", decimalField.get(entry.getKey()));
            item.put("type", getId.invoke(entry.getValue()));
            result.add(item);
        }
        result.sort(Comparator
            .comparing((Map<String, Object> item) -> String.valueOf(item.get("alias")))
            .thenComparingInt(item -> ((Number) item.get("size")).intValue())
            .thenComparingInt(item -> ((Number) item.get("decimal")).intValue())
            .thenComparing(item -> String.valueOf(item.get("type"))));
        return result;
    }

    /** 调用无参数或有参数反射方法，统一保留原始返回值类型。 */
    private static Object invoke(Object target, Class<?> owner, String name) throws Exception {
        return invoke(target, owner, name, new Class<?>[0]);
    }

    private static Object invoke(Object target, Class<?> owner, String name, Class<?>[] parameterTypes, Object... args)
        throws Exception {
        Method method = owner.getMethod(name, parameterTypes);
        return method.invoke(target, args);
    }

    /** 将 Java 数组转换为可序列化列表。 */
    private static List<Object> arrayToList(Object array) {
        if (array == null) {
            return Collections.emptyList();
        }
        List<Object> result = new ArrayList<Object>();
        for (int index = 0; index < Array.getLength(array); index++) {
            result.add(Array.get(array, index));
        }
        return result;
    }

    /** 方言 ID 转为稳定的文件名片段。 */
    private static String slug(String value) {
        return value.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
    }

    /** 使用两个空格缩进生成确定性 JSON，末尾保留换行。 */
    private static String toJson(Object value) throws IOException {
        StringBuilder output = new StringBuilder();
        appendJson(value, output, 0);
        output.append('\n');
        return output.toString();
    }

    @SuppressWarnings("unchecked")
    private static void appendJson(Object value, StringBuilder output, int depth) throws IOException {
        if (value == null) {
            output.append("null");
        } else if (value instanceof String || value instanceof Character) {
            appendQuoted(String.valueOf(value), output);
        } else if (value instanceof Number || value instanceof Boolean) {
            output.append(value);
        } else if (value instanceof Map) {
            appendMap((Map<String, Object>) value, output, depth);
        } else if (value instanceof Collection) {
            appendCollection((Collection<Object>) value, output, depth);
        } else if (value.getClass().isArray()) {
            appendCollection(arrayToList(value), output, depth);
        } else {
            throw new IOException("不支持的 JSON 类型：" + value.getClass().getName());
        }
    }

    private static void appendMap(Map<String, Object> map, StringBuilder output, int depth) throws IOException {
        if (map.isEmpty()) {
            output.append("{}");
            return;
        }
        output.append("{\n");
        int index = 0;
        for (Map.Entry<String, Object> entry : map.entrySet()) {
            indent(output, depth + 1);
            appendQuoted(entry.getKey(), output);
            output.append(": ");
            appendJson(entry.getValue(), output, depth + 1);
            if (++index < map.size()) {
                output.append(',');
            }
            output.append('\n');
        }
        indent(output, depth);
        output.append('}');
    }

    private static void appendCollection(Collection<Object> values, StringBuilder output, int depth) throws IOException {
        if (values.isEmpty()) {
            output.append("[]");
            return;
        }
        output.append("[\n");
        int index = 0;
        for (Object value : values) {
            indent(output, depth + 1);
            appendJson(value, output, depth + 1);
            if (++index < values.size()) {
                output.append(',');
            }
            output.append('\n');
        }
        indent(output, depth);
        output.append(']');
    }

    /** JSON 字符串按控制字符、引号和反斜杠规则转义。 */
    private static void appendQuoted(String value, StringBuilder output) {
        output.append('"');
        for (int index = 0; index < value.length(); index++) {
            char character = value.charAt(index);
            switch (character) {
                case '"': output.append("\\\""); break;
                case '\\': output.append("\\\\"); break;
                case '\b': output.append("\\b"); break;
                case '\f': output.append("\\f"); break;
                case '\n': output.append("\\n"); break;
                case '\r': output.append("\\r"); break;
                case '\t': output.append("\\t"); break;
                default:
                    if (character < 0x20) {
                        output.append(String.format("\\u%04x", (int) character));
                    } else {
                        output.append(character);
                    }
            }
        }
        output.append('"');
    }

    private static void indent(StringBuilder output, int depth) {
        output.append("  ".repeat(depth));
    }
}
