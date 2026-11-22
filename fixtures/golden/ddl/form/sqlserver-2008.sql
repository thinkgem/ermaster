
/* Drop Tables */

IF OBJECT_ID('[form_def]') IS NOT NULL DROP TABLE [form_def];
IF OBJECT_ID('[form_entity_column]') IS NOT NULL DROP TABLE [form_entity_column];
IF OBJECT_ID('[form_entity_join]') IS NOT NULL DROP TABLE [form_entity_join];
IF OBJECT_ID('[form_entity_sub]') IS NOT NULL DROP TABLE [form_entity_sub];
IF OBJECT_ID('[form_query_button]') IS NOT NULL DROP TABLE [form_query_button];
IF OBJECT_ID('[form_query_column]') IS NOT NULL DROP TABLE [form_query_column];
IF OBJECT_ID('[form_query_join]') IS NOT NULL DROP TABLE [form_query_join];
IF OBJECT_ID('[form_query_where]') IS NOT NULL DROP TABLE [form_query_where];
IF OBJECT_ID('[form_query]') IS NOT NULL DROP TABLE [form_query];
IF OBJECT_ID('[form_entity]') IS NOT NULL DROP TABLE [form_entity];
IF OBJECT_ID('[form_permi]') IS NOT NULL DROP TABLE [form_permi];
IF OBJECT_ID('[form_permi_role]') IS NOT NULL DROP TABLE [form_permi_role];
IF OBJECT_ID('[form_query_data_scope]') IS NOT NULL DROP TABLE [form_query_data_scope];
IF OBJECT_ID('[form_query_permi]') IS NOT NULL DROP TABLE [form_query_permi];
IF OBJECT_ID('[form_query_permi_role]') IS NOT NULL DROP TABLE [form_query_permi_role];
IF OBJECT_ID('[form_query_role]') IS NOT NULL DROP TABLE [form_query_role];
IF OBJECT_ID('[form_script]') IS NOT NULL DROP TABLE [form_script];
IF OBJECT_ID('[form_serial_num]') IS NOT NULL DROP TABLE [form_serial_num];
IF OBJECT_ID('[form_serial_num_data]') IS NOT NULL DROP TABLE [form_serial_num_data];




/* Create Tables */

-- 表单定义信息表
CREATE TABLE [form_def]
(
	[form_id] varchar(64) NOT NULL,
	[entity_id] varchar(64) NOT NULL,
	[form_key] varchar(64) NOT NULL,
	[form_name] varchar(200) NOT NULL,
	[form_title] varchar(200) NOT NULL,
	[form_category] varchar(64) NOT NULL,
	[form_type] char(1) NOT NULL,
	[layout_type] char(1) NOT NULL,
	[form_content] text,
	[ext_groovy] text,
	[ext_css] text,
	[ext_js] text,
	[save_before_js] text,
	[save_after_js] text,
	[save_before_groovy] text,
	[save_after_groovy] text,
	[is_main_version] char(1),
	[form_version] decimal(8,0),
	[remarks] nvarchar(255),
	[create_by] varchar(64) NOT NULL,
	[create_date] datetime NOT NULL,
	[update_by] varchar(64) NOT NULL,
	[update_date] datetime NOT NULL,
	[status] char(1) DEFAULT '0' NOT NULL,
	PRIMARY KEY ([form_id])
);


-- 业务实体表
CREATE TABLE [form_entity]
(
	[entity_id] varchar(64) NOT NULL,
	[table_name] varchar(64),
	[entity_name] varchar(200) NOT NULL,
	[form_category] varchar(64) NOT NULL,
	[remarks] nvarchar(255),
	[create_by] varchar(64) NOT NULL,
	[create_date] datetime NOT NULL,
	[update_by] varchar(64) NOT NULL,
	[update_date] datetime NOT NULL,
	[status] char(1) DEFAULT '0' NOT NULL,
	PRIMARY KEY ([entity_id])
);


-- 表单定义字段表
CREATE TABLE [form_entity_column]
(
	[id] varchar(64) NOT NULL,
	[entity_id] varchar(64) NOT NULL,
	[entity_sub_id] varchar(64),
	[column_name] varchar(64) NOT NULL,
	[show_type] varchar(5),
	[show_options] varchar(2000),
	[default_value] varchar(2000),
	[default_value_is_script] char(1),
	[valid_type] varchar(100),
	[valid_regx] varchar(500),
	[css_class] varchar(500),
	[css_style] varchar(500),
	[is_virtual] char(1),
	[table_name] varchar(64),
	[table_by_name] varchar(20),
	[column_comment] varchar(200),
	PRIMARY KEY ([id])
);


-- 业务查询关联表
CREATE TABLE [form_entity_join]
(
	[id] varchar(64) NOT NULL,
	[entity_id] varchar(64) NOT NULL,
	[entity_sub_id] varchar(64),
	[join_type] varchar(10) NOT NULL,
	[join_table_name] varchar(64) NOT NULL,
	[join_table_pk] varchar(64) NOT NULL,
	[main_table_fk] varchar(64) NOT NULL,
	[table_sort] decimal(8,0),
	[return_options] varchar(2000),
	PRIMARY KEY ([id])
);


-- 业务实体副表
CREATE TABLE [form_entity_sub]
(
	[entity_sub_id] varchar(64) NOT NULL,
	[entity_id] varchar(64) NOT NULL,
	[join_type] varchar(10) NOT NULL,
	[sub_table_name] varchar(64) NOT NULL,
	[sub_table_fk] varchar(64) NOT NULL,
	[table_sort] decimal(8,0) NOT NULL,
	PRIMARY KEY ([entity_sub_id])
);


-- 表单定义权限表
CREATE TABLE [form_permi]
(
	[permi_id] varchar(64) NOT NULL,
	[entity_id] varchar(64) NOT NULL,
	[permi_key] varchar(64) NOT NULL,
	[permi_name] nvarchar(100),
	[permi_config] text,
	PRIMARY KEY ([permi_id])
);


-- 表单定义权限角色表
CREATE TABLE [form_permi_role]
(
	[permi_key] varchar(64) NOT NULL,
	[role_code] varchar(64) NOT NULL,
	[permi_role_config] text,
	PRIMARY KEY ([permi_key], [role_code])
);


-- 表单定义查询表
CREATE TABLE [form_query]
(
	[query_id] varchar(64) NOT NULL,
	[entity_id] varchar(64) NOT NULL,
	[query_key] varchar(64) NOT NULL,
	[query_name] varchar(200),
	[query_title] varchar(200),
	[category_code] varchar(64) NOT NULL,
	[query_order_by] varchar(200),
	[query_options] varchar(2000),
	[top_btn_options] varchar(2000),
	[data_grid_options] varchar(2000),
	[is_main_version] char(1),
	[query_version] decimal(8,0),
	[ext_groovy] text,
	[ext_css] text,
	[ext_js] text,
	[query_generation_type] char(1),
	[remarks] nvarchar(255),
	[create_by] varchar(64) NOT NULL,
	[create_date] datetime NOT NULL,
	[update_by] varchar(64) NOT NULL,
	[update_date] datetime NOT NULL,
	[status] char(1) DEFAULT '0' NOT NULL,
	PRIMARY KEY ([query_id])
);


-- 查询列表按钮表
CREATE TABLE [form_query_button]
(
	[id] varchar(64) NOT NULL,
	[query_id] varchar(64) NOT NULL,
	[btn_id] varchar(64) NOT NULL,
	[btn_name] varchar(64) NOT NULL,
	[btn_type] char(1) NOT NULL,
	[btn_sort] decimal(8,0),
	[btn_options] varchar(2000),
	[is_sys] char(1),
	PRIMARY KEY ([id])
);


-- 查询列表列
CREATE TABLE [form_query_column]
(
	[id] varchar(64) NOT NULL,
	[query_id] varchar(64) NOT NULL,
	[table_name] varchar(64),
	[column_name] varchar(64) NOT NULL,
	[column_comment] nvarchar(200),
	[is_show] char(1) NOT NULL,
	[is_return] char(1),
	[column_sort] decimal(8,0),
	[show_options] varchar(2000),
	[btn_options] varchar(500),
	[waring_options] varchar(500),
	[table_by_name] varchar(16),
	[is_excel] char(1),
	PRIMARY KEY ([id])
);


-- 查询列表数据权限配置表
CREATE TABLE [form_query_data_scope]
(
	[id] varchar(64) NOT NULL,
	[query_id] varchar(64),
	[ctrl_type] varchar(64),
	[column_name] varchar(64),
	PRIMARY KEY ([id])
);


-- 业务查询关联表
CREATE TABLE [form_query_join]
(
	[id] varchar(64) NOT NULL,
	[query_id] varchar(64) NOT NULL,
	[join_type] varchar(10) NOT NULL,
	[join_table_name] varchar(64) NOT NULL,
	[join_table_pk] varchar(64) NOT NULL,
	[main_table_fk] varchar(64) NOT NULL,
	[table_sort] decimal(8,0),
	[return_options] varchar(2000),
	[table_by_name] varchar(16),
	PRIMARY KEY ([id])
);


-- 列表权限表
CREATE TABLE [form_query_permi]
(
	[permi_id] varchar(64) NOT NULL,
	[permi_key] varchar(64),
	[permi_name] nvarchar(100),
	[query_id] varchar(64),
	PRIMARY KEY ([permi_id])
);


-- 查询列表角色权限配置表
CREATE TABLE [form_query_permi_role]
(
	[permi_key] varchar(64),
	[role_code] varchar(64),
	[btn_config] varchar(1000),
	[column_config] varchar(2000)
);


-- 表单定义查询角色表
CREATE TABLE [form_query_role]
(
	[query_key] varchar(64) NOT NULL,
	[role_code] varchar(64) NOT NULL,
	PRIMARY KEY ([query_key], [role_code])
);


-- 查询列表条件
CREATE TABLE [form_query_where]
(
	[id] varchar(64) NOT NULL,
	[query_id] varchar(64) NOT NULL,
	[column_name] varchar(64) NOT NULL,
	[oper] varchar(10) NOT NULL,
	[is_new_line] char(1) NOT NULL,
	[show_width] varchar(10),
	[where_sort] decimal(8,0),
	[table_name] varchar(64),
	PRIMARY KEY ([id])
);


-- 脚本管理
CREATE TABLE [form_script]
(
	[id] varchar(64) NOT NULL,
	[script_language] varchar(30),
	[script_type] varchar(20),
	[script_name] nvarchar(100),
	[script_content] text,
	[remarks] nvarchar(255),
	[create_by] varchar(64) NOT NULL,
	[create_date] datetime NOT NULL,
	[update_by] varchar(64) NOT NULL,
	[update_date] datetime NOT NULL,
	[status] char(1) DEFAULT '0' NOT NULL,
	PRIMARY KEY ([id])
);


-- 表单管理-流水号管理
CREATE TABLE [form_serial_num]
(
	[id] varchar(64) NOT NULL,
	[serial_name] nvarchar(50),
	[serial_key] varchar(50),
	[serial_rule] varchar(100),
	[gen_type] char(1),
	[serial_length] decimal,
	[init_num] decimal,
	[step] decimal,
	[remarks] nvarchar(255),
	[create_by] varchar(64) NOT NULL,
	[create_date] datetime NOT NULL,
	[update_by] varchar(64) NOT NULL,
	[update_date] datetime NOT NULL,
	[status] char(1) DEFAULT '0' NOT NULL,
	PRIMARY KEY ([id])
);


-- 流水号数据表
CREATE TABLE [form_serial_num_data]
(
	[id] varchar(64) NOT NULL,
	[form_id] varchar(64),
	[serial_num] varchar(100),
	[gen_type] char(1),
	[remarks] nvarchar(255),
	[create_by] varchar(64) NOT NULL,
	[create_date] datetime NOT NULL,
	[update_by] varchar(64) NOT NULL,
	[update_date] datetime NOT NULL,
	[status] char(1) DEFAULT '0' NOT NULL,
	PRIMARY KEY ([id])
);



