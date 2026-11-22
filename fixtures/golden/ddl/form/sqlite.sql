
/* Drop Tables */

DROP TABLE [form_def];
DROP TABLE [form_entity_column];
DROP TABLE [form_entity_join];
DROP TABLE [form_entity_sub];
DROP TABLE [form_query_button];
DROP TABLE [form_query_column];
DROP TABLE [form_query_join];
DROP TABLE [form_query_where];
DROP TABLE [form_query];
DROP TABLE [form_entity];
DROP TABLE [form_permi];
DROP TABLE [form_permi_role];
DROP TABLE [form_query_data_scope];
DROP TABLE [form_query_permi];
DROP TABLE [form_query_permi_role];
DROP TABLE [form_query_role];
DROP TABLE [form_script];
DROP TABLE [form_serial_num];
DROP TABLE [form_serial_num_data];




/* Create Tables */

-- 业务实体表
CREATE TABLE [form_entity]
(
	[entity_id] text NOT NULL,
	[table_name] text,
	[entity_name] text NOT NULL,
	[form_category] text NOT NULL,
	[remarks] text,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	PRIMARY KEY ([entity_id])
);


-- 表单定义信息表
CREATE TABLE [form_def]
(
	[form_id] text NOT NULL,
	[entity_id] text NOT NULL,
	[form_key] text NOT NULL,
	[form_name] text NOT NULL,
	[form_title] text NOT NULL,
	[form_category] text NOT NULL,
	[form_type] text NOT NULL,
	[layout_type] text NOT NULL,
	[form_content] text,
	[ext_groovy] text,
	[ext_css] text,
	[ext_js] text,
	[save_before_js] text,
	[save_after_js] text,
	[save_before_groovy] text,
	[save_after_groovy] text,
	[is_main_version] text,
	[form_version] numeric,
	[remarks] text,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	PRIMARY KEY ([form_id]),
	FOREIGN KEY ([entity_id])
	REFERENCES [form_entity] ([entity_id])
);


-- 表单定义字段表
CREATE TABLE [form_entity_column]
(
	[id] text NOT NULL,
	[entity_id] text NOT NULL,
	[entity_sub_id] text,
	[column_name] text NOT NULL,
	[show_type] text,
	[show_options] text,
	[default_value] text,
	[default_value_is_script] text,
	[valid_type] text,
	[valid_regx] text,
	[css_class] text,
	[css_style] text,
	[is_virtual] text,
	[table_name] text,
	[table_by_name] text,
	[column_comment] text,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([entity_id])
	REFERENCES [form_entity] ([entity_id])
);


-- 业务实体副表
CREATE TABLE [form_entity_sub]
(
	[entity_sub_id] text NOT NULL,
	[entity_id] text NOT NULL,
	[join_type] text NOT NULL,
	[sub_table_name] text NOT NULL,
	[sub_table_fk] text NOT NULL,
	[table_sort] numeric NOT NULL,
	PRIMARY KEY ([entity_sub_id]),
	FOREIGN KEY ([entity_id])
	REFERENCES [form_entity] ([entity_id])
);


-- 业务查询关联表
CREATE TABLE [form_entity_join]
(
	[id] text NOT NULL,
	[entity_id] text NOT NULL,
	[entity_sub_id] text,
	[join_type] text NOT NULL,
	[join_table_name] text NOT NULL,
	[join_table_pk] text NOT NULL,
	[main_table_fk] text NOT NULL,
	[table_sort] numeric,
	[return_options] text,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([entity_id])
	REFERENCES [form_entity] ([entity_id]),
	FOREIGN KEY ([entity_sub_id])
	REFERENCES [form_entity_sub] ([entity_sub_id])
);


-- 表单定义权限表
CREATE TABLE [form_permi]
(
	[permi_id] text NOT NULL,
	[entity_id] text NOT NULL,
	[permi_key] text NOT NULL,
	[permi_name] text,
	[permi_config] text,
	PRIMARY KEY ([permi_id])
);


-- 表单定义权限角色表
CREATE TABLE [form_permi_role]
(
	[permi_key] text NOT NULL,
	[role_code] text NOT NULL,
	[permi_role_config] text,
	PRIMARY KEY ([permi_key], [role_code])
);


-- 表单定义查询表
CREATE TABLE [form_query]
(
	[query_id] text NOT NULL,
	[entity_id] text NOT NULL,
	[query_key] text NOT NULL,
	[query_name] text,
	[query_title] text,
	[category_code] text NOT NULL,
	[query_order_by] text,
	[query_options] text,
	[top_btn_options] text,
	[data_grid_options] text,
	[is_main_version] text,
	[query_version] numeric,
	[ext_groovy] text,
	[ext_css] text,
	[ext_js] text,
	[query_generation_type] text,
	[remarks] text,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	PRIMARY KEY ([query_id]),
	FOREIGN KEY ([entity_id])
	REFERENCES [form_entity] ([entity_id])
);


-- 查询列表按钮表
CREATE TABLE [form_query_button]
(
	[id] text NOT NULL,
	[query_id] text NOT NULL,
	[btn_id] text NOT NULL,
	[btn_name] text NOT NULL,
	[btn_type] text NOT NULL,
	[btn_sort] numeric,
	[btn_options] text,
	[is_sys] text,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([query_id])
	REFERENCES [form_query] ([query_id])
);


-- 查询列表列
CREATE TABLE [form_query_column]
(
	[id] text NOT NULL,
	[query_id] text NOT NULL,
	[table_name] text,
	[column_name] text NOT NULL,
	[column_comment] text,
	[is_show] text NOT NULL,
	[is_return] text,
	[column_sort] numeric,
	[show_options] text,
	[btn_options] text,
	[waring_options] text,
	[table_by_name] text,
	[is_excel] text,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([query_id])
	REFERENCES [form_query] ([query_id])
);


-- 查询列表数据权限配置表
CREATE TABLE [form_query_data_scope]
(
	[id] text NOT NULL,
	[query_id] text,
	[ctrl_type] text,
	[column_name] text,
	PRIMARY KEY ([id])
);


-- 业务查询关联表
CREATE TABLE [form_query_join]
(
	[id] text NOT NULL,
	[query_id] text NOT NULL,
	[join_type] text NOT NULL,
	[join_table_name] text NOT NULL,
	[join_table_pk] text NOT NULL,
	[main_table_fk] text NOT NULL,
	[table_sort] numeric,
	[return_options] text,
	[table_by_name] text,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([query_id])
	REFERENCES [form_query] ([query_id])
);


-- 列表权限表
CREATE TABLE [form_query_permi]
(
	[permi_id] text NOT NULL,
	[permi_key] text,
	[permi_name] text,
	[query_id] text,
	PRIMARY KEY ([permi_id])
);


-- 查询列表角色权限配置表
CREATE TABLE [form_query_permi_role]
(
	[permi_key] text,
	[role_code] text,
	[btn_config] text,
	[column_config] text
);


-- 表单定义查询角色表
CREATE TABLE [form_query_role]
(
	[query_key] text NOT NULL,
	[role_code] text NOT NULL,
	PRIMARY KEY ([query_key], [role_code])
);


-- 查询列表条件
CREATE TABLE [form_query_where]
(
	[id] text NOT NULL,
	[query_id] text NOT NULL,
	[column_name] text NOT NULL,
	[oper] text NOT NULL,
	[is_new_line] text NOT NULL,
	[show_width] text,
	[where_sort] numeric,
	[table_name] text,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([query_id])
	REFERENCES [form_query] ([query_id])
);


-- 脚本管理
CREATE TABLE [form_script]
(
	[id] text NOT NULL,
	[script_language] text,
	[script_type] text,
	[script_name] text,
	[script_content] text,
	[remarks] text,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	PRIMARY KEY ([id])
);


-- 表单管理-流水号管理
CREATE TABLE [form_serial_num]
(
	[id] text NOT NULL,
	[serial_name] text,
	[serial_key] text,
	[serial_rule] text,
	[gen_type] text,
	[serial_length] numeric,
	[init_num] numeric,
	[step] numeric,
	[remarks] text,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	PRIMARY KEY ([id])
);


-- 流水号数据表
CREATE TABLE [form_serial_num_data]
(
	[id] text NOT NULL,
	[form_id] text,
	[serial_num] text,
	[gen_type] text,
	[remarks] text,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	PRIMARY KEY ([id])
);



