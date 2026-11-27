

/* Create Tables */

-- 业务分类
CREATE TABLE [js_biz_category]
(
	[category_code] text NOT NULL,
	[view_code] text,
	[category_name] text NOT NULL,
	[parent_code] text NOT NULL,
	[parent_codes] text NOT NULL,
	[tree_sort] numeric NOT NULL,
	[tree_sorts] text NOT NULL,
	[tree_leaf] text NOT NULL,
	[tree_level] numeric NOT NULL,
	[tree_names] text NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	PRIMARY KEY ([category_code])
);


-- 代码生成表
CREATE TABLE [js_gen_table]
(
	[table_name] text NOT NULL,
	[class_name] text NOT NULL,
	[comments] text NOT NULL,
	[parent_table_name] text,
	[parent_table_fk_name] text,
	[data_source_name] text,
	[tpl_category] text,
	[package_name] text,
	[module_name] text,
	[sub_module_name] text,
	[function_name] text,
	[function_name_simple] text,
	[function_author] text,
	[gen_base_dir] text,
	[gen_front_dir] text,
	[options] text,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	PRIMARY KEY ([table_name])
);


-- 代码生成表列
CREATE TABLE [js_gen_table_column]
(
	[id] text NOT NULL,
	[table_name] text NOT NULL,
	[column_name] text NOT NULL,
	[column_sort] numeric,
	[column_type] text NOT NULL,
	[column_label] text,
	[comments] text NOT NULL,
	[attr_name] text NOT NULL,
	[attr_type] text NOT NULL,
	[is_pk] text,
	[is_null] text,
	[is_insert] text,
	[is_update] text,
	[is_list] text,
	[is_query] text,
	[query_type] text,
	[is_edit] text,
	[show_type] text,
	[options] text,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([table_name])
	REFERENCES [js_gen_table] ([table_name])
);


-- 行政区划
CREATE TABLE [js_sys_area]
(
	[area_code] text NOT NULL,
	[area_name] text NOT NULL,
	[parent_code] text NOT NULL,
	[parent_codes] text NOT NULL,
	[tree_sort] numeric NOT NULL,
	[tree_sorts] text NOT NULL,
	[tree_leaf] text NOT NULL,
	[tree_level] numeric NOT NULL,
	[tree_names] text NOT NULL,
	[area_type] text,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	PRIMARY KEY ([area_code])
);


-- 公司表
CREATE TABLE [js_sys_company]
(
	[company_code] text NOT NULL,
	[view_code] text NOT NULL,
	[company_name] text NOT NULL,
	[full_name] text NOT NULL,
	[parent_code] text NOT NULL,
	[parent_codes] text NOT NULL,
	[tree_sort] numeric NOT NULL,
	[tree_sorts] text NOT NULL,
	[tree_leaf] text NOT NULL,
	[tree_level] numeric NOT NULL,
	[tree_names] text NOT NULL,
	[area_code] text,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	[extend_s1] text,
	[extend_s2] text,
	[extend_s3] text,
	[extend_s4] text,
	[extend_s5] text,
	[extend_s6] text,
	[extend_s7] text,
	[extend_s8] text,
	[extend_i1] numeric,
	[extend_i2] numeric,
	[extend_i3] numeric,
	[extend_i4] numeric,
	[extend_f1] numeric,
	[extend_f2] numeric,
	[extend_f3] numeric,
	[extend_f4] numeric,
	[extend_d1] none,
	[extend_d2] none,
	[extend_d3] none,
	[extend_d4] none,
	[extend_json] text,
	PRIMARY KEY ([company_code]),
	FOREIGN KEY ([area_code])
	REFERENCES [js_sys_area] ([area_code])
);


-- 组织机构表
CREATE TABLE [js_sys_office]
(
	[office_code] text NOT NULL,
	[view_code] text NOT NULL,
	[office_name] text NOT NULL,
	[full_name] text NOT NULL,
	[parent_code] text NOT NULL,
	[parent_codes] text NOT NULL,
	[tree_sort] numeric NOT NULL,
	[tree_sorts] text NOT NULL,
	[tree_leaf] text NOT NULL,
	[tree_level] numeric NOT NULL,
	[tree_names] text NOT NULL,
	[office_type] text NOT NULL,
	[leader] text,
	[phone] text,
	[address] text,
	[zip_code] text,
	[email] text,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	[extend_s1] text,
	[extend_s2] text,
	[extend_s3] text,
	[extend_s4] text,
	[extend_s5] text,
	[extend_s6] text,
	[extend_s7] text,
	[extend_s8] text,
	[extend_i1] numeric,
	[extend_i2] numeric,
	[extend_i3] numeric,
	[extend_i4] numeric,
	[extend_f1] numeric,
	[extend_f2] numeric,
	[extend_f3] numeric,
	[extend_f4] numeric,
	[extend_d1] none,
	[extend_d2] none,
	[extend_d3] none,
	[extend_d4] none,
	[extend_json] text,
	PRIMARY KEY ([office_code])
);


-- 公司部门关联表
CREATE TABLE [js_sys_company_office]
(
	[company_code] text NOT NULL,
	[office_code] text NOT NULL,
	PRIMARY KEY ([company_code], [office_code]),
	FOREIGN KEY ([company_code])
	REFERENCES [js_sys_company] ([company_code]),
	FOREIGN KEY ([office_code])
	REFERENCES [js_sys_office] ([office_code])
);


-- 参数配置表
CREATE TABLE [js_sys_config]
(
	[id] text NOT NULL,
	[config_name] text NOT NULL,
	[config_key] text NOT NULL,
	[config_value] text,
	[is_sys] text NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	PRIMARY KEY ([id])
);


-- 字典类型表
CREATE TABLE [js_sys_dict_type]
(
	[id] text NOT NULL,
	[dict_name] text NOT NULL,
	[dict_type] text NOT NULL,
	[is_sys] text NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	PRIMARY KEY ([id])
);


-- 字典数据表
CREATE TABLE [js_sys_dict_data]
(
	[dict_code] text NOT NULL,
	[dict_label] text NOT NULL,
	[parent_code] text NOT NULL,
	[parent_codes] text NOT NULL,
	[tree_sort] numeric NOT NULL,
	[tree_sorts] text NOT NULL,
	[tree_leaf] text NOT NULL,
	[tree_level] numeric NOT NULL,
	[tree_names] text NOT NULL,
	[dict_value] text NOT NULL,
	[dict_icon] text,
	[dict_type] text NOT NULL,
	[is_sys] text NOT NULL,
	[description] text,
	[css_style] text,
	[css_class] text,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	[extend_s1] text,
	[extend_s2] text,
	[extend_s3] text,
	[extend_s4] text,
	[extend_s5] text,
	[extend_s6] text,
	[extend_s7] text,
	[extend_s8] text,
	[extend_i1] numeric,
	[extend_i2] numeric,
	[extend_i3] numeric,
	[extend_i4] numeric,
	[extend_f1] numeric,
	[extend_f2] numeric,
	[extend_f3] numeric,
	[extend_f4] numeric,
	[extend_d1] none,
	[extend_d2] none,
	[extend_d3] none,
	[extend_d4] none,
	[extend_json] text,
	PRIMARY KEY ([dict_code]),
	FOREIGN KEY ([dict_type])
	REFERENCES [js_sys_dict_type] ([dict_type])
);


-- 员工表
CREATE TABLE [js_sys_employee]
(
	[emp_code] text NOT NULL,
	[emp_name] text NOT NULL,
	[emp_name_en] text,
	[emp_no] text,
	[office_code] text NOT NULL,
	[office_name] text NOT NULL,
	[company_code] text,
	[company_name] text,
	[status] text NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	PRIMARY KEY ([emp_code]),
	FOREIGN KEY ([company_code])
	REFERENCES [js_sys_company] ([company_code]),
	FOREIGN KEY ([office_code])
	REFERENCES [js_sys_office] ([office_code])
);


-- 员工岗位表
CREATE TABLE [js_sys_post]
(
	[post_code] text NOT NULL,
	[view_code] text,
	[post_name] text NOT NULL,
	[post_type] text,
	[post_sort] numeric,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	PRIMARY KEY ([post_code])
);


-- 员工附属机构关系表
CREATE TABLE [js_sys_employee_office]
(
	[id] text NOT NULL,
	[emp_code] text NOT NULL,
	[office_code] text NOT NULL,
	[post_code] text,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([emp_code])
	REFERENCES [js_sys_employee] ([emp_code]),
	FOREIGN KEY ([office_code])
	REFERENCES [js_sys_office] ([office_code]),
	FOREIGN KEY ([post_code])
	REFERENCES [js_sys_post] ([post_code])
);


-- 员工与岗位关联表
CREATE TABLE [js_sys_employee_post]
(
	[emp_code] text NOT NULL,
	[post_code] text NOT NULL,
	PRIMARY KEY ([emp_code], [post_code]),
	FOREIGN KEY ([emp_code])
	REFERENCES [js_sys_employee] ([emp_code]),
	FOREIGN KEY ([post_code])
	REFERENCES [js_sys_post] ([post_code])
);


-- 文件实体表
CREATE TABLE [js_sys_file_entity]
(
	[file_id] text NOT NULL,
	[file_md5] text NOT NULL,
	[file_path] text NOT NULL,
	[file_content_type] text NOT NULL,
	[file_extension] text NOT NULL,
	[file_size] numeric NOT NULL,
	[file_meta] text,
	[file_preview] text,
	PRIMARY KEY ([file_id])
);


-- 文件上传表
CREATE TABLE [js_sys_file_upload]
(
	[id] text NOT NULL,
	[file_id] text NOT NULL,
	[file_name] text NOT NULL,
	[file_type] text NOT NULL,
	[file_sort] numeric,
	[biz_key] text,
	[biz_type] text,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[extend_s1] text,
	[extend_s2] text,
	[extend_s3] text,
	[extend_s4] text,
	[extend_s5] text,
	[extend_s6] text,
	[extend_s7] text,
	[extend_s8] text,
	[extend_i1] numeric,
	[extend_i2] numeric,
	[extend_i3] numeric,
	[extend_i4] numeric,
	[extend_f1] numeric,
	[extend_f2] numeric,
	[extend_f3] numeric,
	[extend_f4] numeric,
	[extend_d1] none,
	[extend_d2] none,
	[extend_d3] none,
	[extend_d4] none,
	[extend_json] text,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([file_id])
	REFERENCES [js_sys_file_entity] ([file_id])
);


-- 作业调度表
CREATE TABLE [js_sys_job]
(
	[job_name] text NOT NULL,
	[job_group] text NOT NULL,
	[description] text NOT NULL,
	[invoke_target] text NOT NULL,
	[job_type] text DEFAULT 'cron' NOT NULL,
	[job_priority] numeric,
	[start_time] none,
	[start_delay] numeric,
	[repeat_interval] numeric,
	[repeat_count] numeric,
	[cron_expression] text NOT NULL,
	[rule_expression] text,
	[misfire_instruction] numeric NOT NULL,
	[concurrent] text NOT NULL,
	[instance_name] text DEFAULT 'JeeSiteScheduler' NOT NULL,
	[status] text NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	PRIMARY KEY ([job_name], [job_group])
);


-- 作业调度日志表
CREATE TABLE [js_sys_job_log]
(
	[id] text NOT NULL,
	[job_name] text NOT NULL,
	[job_group] text NOT NULL,
	[job_type] text,
	[job_event] text,
	[job_message] text,
	[is_exception] text,
	[exception_info] text,
	[create_date] none,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([job_name], [job_group])
	REFERENCES [js_sys_job] ([job_name], [job_group])
);


-- 国际化语言
CREATE TABLE [js_sys_lang]
(
	[id] text NOT NULL,
	[module_code] text NOT NULL,
	[lang_code] text NOT NULL,
	[lang_text] text NOT NULL,
	[lang_type] text NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	PRIMARY KEY ([id])
);


-- 操作日志表
CREATE TABLE [js_sys_log]
(
	[id] text NOT NULL,
	[log_type] text NOT NULL,
	[log_title] text NOT NULL,
	[create_by] text NOT NULL,
	[create_by_name] text NOT NULL,
	[create_date] none NOT NULL,
	[request_uri] text,
	[request_method] text,
	[request_params] text,
	[diff_modify_data] text,
	[biz_key] text,
	[biz_type] text,
	[remote_addr] text NOT NULL,
	[server_addr] text NOT NULL,
	[is_exception] text,
	[exception_info] text,
	[user_agent] text,
	[device_name] text,
	[browser_name] text,
	[execute_time] numeric,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	PRIMARY KEY ([id])
);


-- 菜单表
CREATE TABLE [js_sys_menu]
(
	[menu_code] text NOT NULL,
	[menu_name] text NOT NULL,
	[parent_code] text NOT NULL,
	[parent_codes] text NOT NULL,
	[tree_sort] numeric NOT NULL,
	[tree_sorts] text NOT NULL,
	[tree_leaf] text NOT NULL,
	[tree_level] numeric NOT NULL,
	[tree_names] text NOT NULL,
	[menu_type] text NOT NULL,
	[menu_href] text,
	[menu_target] text,
	[menu_icon] text,
	[menu_color] text,
	[menu_title] text,
	[permission] text,
	[weight] numeric,
	[is_show] text NOT NULL,
	[sys_code] text NOT NULL,
	[module_codes] text NOT NULL,
	[component] text,
	[params] text,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[extend_s1] text,
	[extend_s2] text,
	[extend_s3] text,
	[extend_s4] text,
	[extend_s5] text,
	[extend_s6] text,
	[extend_s7] text,
	[extend_s8] text,
	[extend_i1] numeric,
	[extend_i2] numeric,
	[extend_i3] numeric,
	[extend_i4] numeric,
	[extend_f1] numeric,
	[extend_f2] numeric,
	[extend_f3] numeric,
	[extend_f4] numeric,
	[extend_d1] none,
	[extend_d2] none,
	[extend_d3] none,
	[extend_d4] none,
	[extend_json] text,
	PRIMARY KEY ([menu_code])
);


-- 角色表
CREATE TABLE [js_sys_role]
(
	[role_code] text NOT NULL,
	[role_name] text NOT NULL,
	[view_code] text,
	[role_type] text,
	[role_sort] numeric,
	[is_sys] text,
	[is_show] text DEFAULT '1',
	[user_type] text,
	[desktop_url] text,
	[data_scope] text,
	[biz_scope] text,
	[sys_codes] text,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	[extend_s1] text,
	[extend_s2] text,
	[extend_s3] text,
	[extend_s4] text,
	[extend_s5] text,
	[extend_s6] text,
	[extend_s7] text,
	[extend_s8] text,
	[extend_i1] numeric,
	[extend_i2] numeric,
	[extend_i3] numeric,
	[extend_i4] numeric,
	[extend_f1] numeric,
	[extend_f2] numeric,
	[extend_f3] numeric,
	[extend_f4] numeric,
	[extend_d1] none,
	[extend_d2] none,
	[extend_d3] none,
	[extend_d4] none,
	[extend_json] text,
	PRIMARY KEY ([role_code])
);


-- 菜单数据权限
CREATE TABLE [js_sys_menu_data_scope]
(
	[id] text NOT NULL,
	[role_code] text NOT NULL,
	[menu_code] text NOT NULL,
	[rule_name] text NOT NULL,
	[rule_type] text NOT NULL,
	[rule_config] text NOT NULL,
	[status] text NOT NULL,
	[remarks] text,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([menu_code])
	REFERENCES [js_sys_menu] ([menu_code]),
	FOREIGN KEY ([role_code])
	REFERENCES [js_sys_role] ([role_code])
);


-- 模块表
CREATE TABLE [js_sys_module]
(
	[module_code] text NOT NULL,
	[module_name] text NOT NULL,
	[description] text,
	[main_class_name] text,
	[package_name] text,
	[module_sort] numeric,
	[current_version] text,
	[upgrade_info] text,
	[gen_base_dir] text,
	[gen_front_dir] text,
	[tpl_category] text,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	PRIMARY KEY ([module_code])
);


-- 内部消息
CREATE TABLE [js_sys_msg_inner]
(
	[id] text NOT NULL,
	[msg_title] text NOT NULL,
	[content_level] text NOT NULL,
	[content_type] text,
	[msg_content] text NOT NULL,
	[receive_type] text NOT NULL,
	[receive_codes] text,
	[receive_names] text,
	[send_user_code] text,
	[send_user_name] text,
	[send_date] none,
	[is_attac] text,
	[notify_types] text,
	[status] text NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	PRIMARY KEY ([id])
);


-- 内部消息发送记录表
CREATE TABLE [js_sys_msg_inner_record]
(
	[id] text NOT NULL,
	[msg_inner_id] text NOT NULL,
	[receive_user_code] text NOT NULL,
	[receive_user_name] text NOT NULL,
	[read_status] text NOT NULL,
	[read_date] none,
	[is_star] text,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([msg_inner_id])
	REFERENCES [js_sys_msg_inner] ([id])
);


-- 消息推送表
CREATE TABLE [js_sys_msg_push]
(
	[id] text NOT NULL,
	[msg_type] text NOT NULL,
	[msg_title] text NOT NULL,
	[msg_content] text NOT NULL,
	[biz_key] text,
	[biz_type] text,
	[receive_code] text NOT NULL,
	[receive_user_code] text NOT NULL,
	[receive_user_name] text NOT NULL,
	[send_user_code] text NOT NULL,
	[send_user_name] text NOT NULL,
	[send_date] none NOT NULL,
	[is_merge_push] text,
	[plan_push_date] none,
	[push_number] integer,
	[push_return_code] text,
	[push_return_msg_id] text,
	[push_return_content] text,
	[push_status] text,
	[push_date] none,
	[read_status] text,
	[read_date] none,
	PRIMARY KEY ([id])
);


-- 消息已推送表
CREATE TABLE [js_sys_msg_pushed]
(
	[id] text NOT NULL,
	[msg_type] text NOT NULL,
	[msg_title] text NOT NULL,
	[msg_content] text NOT NULL,
	[biz_key] text,
	[biz_type] text,
	[receive_code] text NOT NULL,
	[receive_user_code] text NOT NULL,
	[receive_user_name] text NOT NULL,
	[send_user_code] text NOT NULL,
	[send_user_name] text NOT NULL,
	[send_date] none NOT NULL,
	[is_merge_push] text,
	[plan_push_date] none,
	[push_number] integer,
	[push_return_content] text,
	[push_return_code] text,
	[push_return_msg_id] text,
	[push_status] text,
	[push_date] none,
	[read_status] text,
	[read_date] none,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([id])
	REFERENCES [js_sys_msg_push] ([id])
);


-- 消息模板
CREATE TABLE [js_sys_msg_template]
(
	[id] text NOT NULL,
	[module_code] text,
	[tpl_key] text NOT NULL,
	[tpl_name] text NOT NULL,
	[tpl_type] text NOT NULL,
	[tpl_content] text NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	PRIMARY KEY ([id])
);


-- 部门与角色关联表
CREATE TABLE [js_sys_office_role]
(
	[office_code] text NOT NULL,
	[role_code] text NOT NULL,
	PRIMARY KEY ([office_code], [role_code]),
	FOREIGN KEY ([office_code])
	REFERENCES [js_sys_office] ([office_code]),
	FOREIGN KEY ([role_code])
	REFERENCES [js_sys_role] ([role_code])
);


-- 岗位与角色关联表
CREATE TABLE [js_sys_post_role]
(
	[post_code] text NOT NULL,
	[role_code] text NOT NULL,
	PRIMARY KEY ([post_code], [role_code]),
	FOREIGN KEY ([post_code])
	REFERENCES [js_sys_post] ([post_code]),
	FOREIGN KEY ([role_code])
	REFERENCES [js_sys_role] ([role_code])
);


-- 角色数据权限表
CREATE TABLE [js_sys_role_data_scope]
(
	[role_code] text NOT NULL,
	[menu_code] text DEFAULT '0' NOT NULL,
	[ctrl_type] text NOT NULL,
	[ctrl_data] text NOT NULL,
	[ctrl_permi] text NOT NULL,
	PRIMARY KEY ([role_code], [menu_code], [ctrl_type], [ctrl_data], [ctrl_permi]),
	FOREIGN KEY ([menu_code])
	REFERENCES [js_sys_menu] ([menu_code]),
	FOREIGN KEY ([role_code])
	REFERENCES [js_sys_role] ([role_code])
);


-- 角色字段权限
CREATE TABLE [js_sys_role_field_scope]
(
	[id] text NOT NULL,
	[role_code] text NOT NULL,
	[menu_code] text NOT NULL,
	[entity_name] text NOT NULL,
	[entity_label] text NOT NULL,
	[entity_class] text NOT NULL,
	[field_config] text NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([menu_code])
	REFERENCES [js_sys_menu] ([menu_code]),
	FOREIGN KEY ([role_code])
	REFERENCES [js_sys_role] ([role_code])
);


-- 角色与菜单关联表
CREATE TABLE [js_sys_role_menu]
(
	[role_code] text NOT NULL,
	[menu_code] text NOT NULL,
	PRIMARY KEY ([role_code], [menu_code]),
	FOREIGN KEY ([menu_code])
	REFERENCES [js_sys_menu] ([menu_code]),
	FOREIGN KEY ([role_code])
	REFERENCES [js_sys_role] ([role_code])
);


-- 用户表
CREATE TABLE [js_sys_user]
(
	[user_code] text NOT NULL,
	[login_code] text NOT NULL,
	[user_name] text NOT NULL,
	[password] text NOT NULL,
	[email] text,
	[mobile] text,
	[phone] text,
	[sex] text,
	[avatar] text,
	[sign] text,
	[wx_openid] text,
	[mobile_imei] text,
	[user_type] text NOT NULL,
	[ref_code] text,
	[ref_name] text,
	[mgr_type] text NOT NULL,
	[pwd_security_level] numeric,
	[pwd_update_date] none,
	[pwd_update_record] text,
	[pwd_question] text,
	[pwd_question_answer] text,
	[pwd_question_2] text,
	[pwd_question_answer_2] text,
	[pwd_question_3] text,
	[pwd_question_answer_3] text,
	[pwd_quest_update_date] none,
	[last_login_ip] text,
	[last_login_date] none,
	[freeze_date] none,
	[freeze_cause] text,
	[user_weight] numeric DEFAULT 0,
	[status] text NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	[extend_s1] text,
	[extend_s2] text,
	[extend_s3] text,
	[extend_s4] text,
	[extend_s5] text,
	[extend_s6] text,
	[extend_s7] text,
	[extend_s8] text,
	[extend_i1] numeric,
	[extend_i2] numeric,
	[extend_i3] numeric,
	[extend_i4] numeric,
	[extend_f1] numeric,
	[extend_f2] numeric,
	[extend_f3] numeric,
	[extend_f4] numeric,
	[extend_d1] none,
	[extend_d2] none,
	[extend_d3] none,
	[extend_d4] none,
	[extend_json] text,
	PRIMARY KEY ([user_code]),
	FOREIGN KEY ([ref_code])
	REFERENCES [js_sys_employee] ([emp_code])
);


-- 用户数据权限表
CREATE TABLE [js_sys_user_data_scope]
(
	[user_code] text NOT NULL,
	[ctrl_type] text NOT NULL,
	[ctrl_data] text NOT NULL,
	[ctrl_permi] text NOT NULL,
	PRIMARY KEY ([user_code], [ctrl_type], [ctrl_data], [ctrl_permi]),
	FOREIGN KEY ([user_code])
	REFERENCES [js_sys_user] ([user_code])
);


-- 用户与角色关联表
CREATE TABLE [js_sys_user_role]
(
	[user_code] text NOT NULL,
	[role_code] text NOT NULL,
	PRIMARY KEY ([user_code], [role_code]),
	FOREIGN KEY ([role_code])
	REFERENCES [js_sys_role] ([role_code]),
	FOREIGN KEY ([user_code])
	REFERENCES [js_sys_user] ([user_code])
);



/* Create Indexes */

CREATE INDEX [idx_biz_category_vc] ON [js_biz_category] ([view_code]);
CREATE INDEX [idx_biz_category_pc] ON [js_biz_category] ([parent_code]);
CREATE INDEX [idx_biz_category_pcc] ON [js_biz_category] ([parent_codes]);
CREATE INDEX [idx_biz_category_ts] ON [js_biz_category] ([tree_sort]);
CREATE INDEX [idx_biz_category_tss] ON [js_biz_category] ([tree_sorts]);
CREATE INDEX [idx_biz_category_st] ON [js_biz_category] ([status]);
CREATE INDEX [idx_biz_category_cc] ON [js_biz_category] ([corp_code]);
CREATE INDEX [idx_gen_table_ptn] ON [js_gen_table] ([parent_table_name]);
CREATE INDEX [idx_gen_table_column_tn] ON [js_gen_table_column] ([table_name]);
CREATE INDEX [idx_sys_area_pc] ON [js_sys_area] ([parent_code]);
CREATE INDEX [idx_sys_area_ts] ON [js_sys_area] ([tree_sort]);
CREATE INDEX [idx_sys_area_status] ON [js_sys_area] ([status]);
CREATE INDEX [idx_sys_area_pcs] ON [js_sys_area] ([parent_codes]);
CREATE INDEX [idx_sys_area_tss] ON [js_sys_area] ([tree_sorts]);
CREATE INDEX [idx_sys_company_cc] ON [js_sys_company] ([corp_code]);
CREATE INDEX [idx_sys_company_pc] ON [js_sys_company] ([parent_code]);
CREATE INDEX [idx_sys_company_ts] ON [js_sys_company] ([tree_sort]);
CREATE INDEX [idx_sys_company_status] ON [js_sys_company] ([status]);
CREATE INDEX [idx_sys_company_vc] ON [js_sys_company] ([view_code]);
CREATE INDEX [idx_sys_company_pcs] ON [js_sys_company] ([parent_codes]);
CREATE INDEX [idx_sys_company_tss] ON [js_sys_company] ([tree_sorts]);
CREATE UNIQUE INDEX [idx_sys_config_key] ON [js_sys_config] ([config_key]);
CREATE INDEX [idx_sys_dict_data_cc] ON [js_sys_dict_data] ([corp_code]);
CREATE INDEX [idx_sys_dict_data_dt] ON [js_sys_dict_data] ([dict_type]);
CREATE INDEX [idx_sys_dict_data_pc] ON [js_sys_dict_data] ([parent_code]);
CREATE INDEX [idx_sys_dict_data_status] ON [js_sys_dict_data] ([status]);
CREATE INDEX [idx_sys_dict_data_pcs] ON [js_sys_dict_data] ([parent_codes]);
CREATE INDEX [idx_sys_dict_data_ts] ON [js_sys_dict_data] ([tree_sort]);
CREATE INDEX [idx_sys_dict_data_tss] ON [js_sys_dict_data] ([tree_sorts]);
CREATE INDEX [idx_sys_dict_data_dv] ON [js_sys_dict_data] ([dict_value]);
CREATE INDEX [idx_sys_dict_type_is] ON [js_sys_dict_type] ([is_sys]);
CREATE INDEX [idx_sys_dict_type_status] ON [js_sys_dict_type] ([status]);
CREATE INDEX [idx_sys_employee_cco] ON [js_sys_employee] ([company_code]);
CREATE INDEX [idx_sys_employee_cc] ON [js_sys_employee] ([corp_code]);
CREATE INDEX [idx_sys_employee_ud] ON [js_sys_employee] ([update_date]);
CREATE INDEX [idx_sys_employee_oc] ON [js_sys_employee] ([office_code]);
CREATE INDEX [idx_sys_employee_status] ON [js_sys_employee] ([status]);
CREATE INDEX [idx_sys_file_entity_md5] ON [js_sys_file_entity] ([file_md5]);
CREATE INDEX [idx_sys_file_entity_size] ON [js_sys_file_entity] ([file_size]);
CREATE INDEX [idx_sys_file_biz_ft] ON [js_sys_file_upload] ([file_type]);
CREATE INDEX [idx_sys_file_biz_fi] ON [js_sys_file_upload] ([file_id]);
CREATE INDEX [idx_sys_file_biz_status] ON [js_sys_file_upload] ([status]);
CREATE INDEX [idx_sys_file_biz_cb] ON [js_sys_file_upload] ([create_by]);
CREATE INDEX [idx_sys_file_biz_ud] ON [js_sys_file_upload] ([update_date]);
CREATE INDEX [idx_sys_file_biz_bt] ON [js_sys_file_upload] ([biz_type]);
CREATE INDEX [idx_sys_file_biz_bk] ON [js_sys_file_upload] ([biz_key]);
CREATE INDEX [idx_sys_job_status] ON [js_sys_job] ([status]);
CREATE INDEX [idx_sys_job_log_jn] ON [js_sys_job_log] ([job_name]);
CREATE INDEX [idx_sys_job_log_jg] ON [js_sys_job_log] ([job_group]);
CREATE INDEX [idx_sys_job_log_t] ON [js_sys_job_log] ([job_type]);
CREATE INDEX [idx_sys_job_log_e] ON [js_sys_job_log] ([job_event]);
CREATE INDEX [idx_sys_job_log_ie] ON [js_sys_job_log] ([is_exception]);
CREATE INDEX [idx_sys_lang_code] ON [js_sys_lang] ([lang_code]);
CREATE INDEX [idx_sys_lang_type] ON [js_sys_lang] ([lang_type]);
CREATE INDEX [idx_sys_log_cb] ON [js_sys_log] ([create_by]);
CREATE INDEX [idx_sys_log_cc] ON [js_sys_log] ([corp_code]);
CREATE INDEX [idx_sys_log_lt] ON [js_sys_log] ([log_type]);
CREATE INDEX [idx_sys_log_bk] ON [js_sys_log] ([biz_key]);
CREATE INDEX [idx_sys_log_bt] ON [js_sys_log] ([biz_type]);
CREATE INDEX [idx_sys_log_ie] ON [js_sys_log] ([is_exception]);
CREATE INDEX [idx_sys_log_cd] ON [js_sys_log] ([create_date]);
CREATE INDEX [idx_sys_menu_pc] ON [js_sys_menu] ([parent_code]);
CREATE INDEX [idx_sys_menu_ts] ON [js_sys_menu] ([tree_sort]);
CREATE INDEX [idx_sys_menu_status] ON [js_sys_menu] ([status]);
CREATE INDEX [idx_sys_menu_mt] ON [js_sys_menu] ([menu_type]);
CREATE INDEX [idx_sys_menu_pss] ON [js_sys_menu] ([parent_codes]);
CREATE INDEX [idx_sys_menu_tss] ON [js_sys_menu] ([tree_sorts]);
CREATE INDEX [idx_sys_menu_sc] ON [js_sys_menu] ([sys_code]);
CREATE INDEX [idx_sys_menu_is] ON [js_sys_menu] ([is_show]);
CREATE INDEX [idx_sys_menu_mcs] ON [js_sys_menu] ([module_codes]);
CREATE INDEX [idx_sys_menu_wt] ON [js_sys_menu] ([weight]);
CREATE INDEX [idx_sys_menu_ds_mc] ON [js_sys_menu_data_scope] ([menu_code]);
CREATE INDEX [idx_sys_menu_ds_rc] ON [js_sys_menu_data_scope] ([role_code]);
CREATE INDEX [idx_sys_menu_ds_st] ON [js_sys_menu_data_scope] ([status]);
CREATE INDEX [idx_sys_module_status] ON [js_sys_module] ([status]);
CREATE INDEX [idx_sys_msg_inner_cb] ON [js_sys_msg_inner] ([create_by]);
CREATE INDEX [idx_sys_msg_inner_status] ON [js_sys_msg_inner] ([status]);
CREATE INDEX [idx_sys_msg_inner_cl] ON [js_sys_msg_inner] ([content_level]);
CREATE INDEX [idx_sys_msg_inner_sc] ON [js_sys_msg_inner] ([send_user_code]);
CREATE INDEX [idx_sys_msg_inner_sd] ON [js_sys_msg_inner] ([send_date]);
CREATE INDEX [idx_sys_msg_inner_r_mi] ON [js_sys_msg_inner_record] ([msg_inner_id]);
CREATE INDEX [idx_sys_msg_inner_r_ruc] ON [js_sys_msg_inner_record] ([receive_user_code]);
CREATE INDEX [idx_sys_msg_inner_r_stat] ON [js_sys_msg_inner_record] ([read_status]);
CREATE INDEX [idx_sys_msg_inner_r_star] ON [js_sys_msg_inner_record] ([is_star]);
CREATE INDEX [idx_sys_msg_push_type] ON [js_sys_msg_push] ([msg_type]);
CREATE INDEX [idx_sys_msg_push_rc] ON [js_sys_msg_push] ([receive_code]);
CREATE INDEX [idx_sys_msg_push_uc] ON [js_sys_msg_push] ([receive_user_code]);
CREATE INDEX [idx_sys_msg_push_suc] ON [js_sys_msg_push] ([send_user_code]);
CREATE INDEX [idx_sys_msg_push_pd] ON [js_sys_msg_push] ([plan_push_date]);
CREATE INDEX [idx_sys_msg_push_ps] ON [js_sys_msg_push] ([push_status]);
CREATE INDEX [idx_sys_msg_push_rs] ON [js_sys_msg_push] ([read_status]);
CREATE INDEX [idx_sys_msg_push_bk] ON [js_sys_msg_push] ([biz_key]);
CREATE INDEX [idx_sys_msg_push_bt] ON [js_sys_msg_push] ([biz_type]);
CREATE INDEX [idx_sys_msg_push_imp] ON [js_sys_msg_push] ([is_merge_push]);
CREATE INDEX [idx_sys_msg_pushed_type] ON [js_sys_msg_pushed] ([msg_type]);
CREATE INDEX [idx_sys_msg_pushed_rc] ON [js_sys_msg_pushed] ([receive_code]);
CREATE INDEX [idx_sys_msg_pushed_uc] ON [js_sys_msg_pushed] ([receive_user_code]);
CREATE INDEX [idx_sys_msg_pushed_suc] ON [js_sys_msg_pushed] ([send_user_code]);
CREATE INDEX [idx_sys_msg_pushed_pd] ON [js_sys_msg_pushed] ([plan_push_date]);
CREATE INDEX [idx_sys_msg_pushed_ps] ON [js_sys_msg_pushed] ([push_status]);
CREATE INDEX [idx_sys_msg_pushed_rs] ON [js_sys_msg_pushed] ([read_status]);
CREATE INDEX [idx_sys_msg_pushed_bk] ON [js_sys_msg_pushed] ([biz_key]);
CREATE INDEX [idx_sys_msg_pushed_bt] ON [js_sys_msg_pushed] ([biz_type]);
CREATE INDEX [idx_sys_msg_pushed_imp] ON [js_sys_msg_pushed] ([is_merge_push]);
CREATE INDEX [idx_sys_msg_tpl_key] ON [js_sys_msg_template] ([tpl_key]);
CREATE INDEX [idx_sys_msg_tpl_type] ON [js_sys_msg_template] ([tpl_type]);
CREATE INDEX [idx_sys_msg_tpl_status] ON [js_sys_msg_template] ([status]);
CREATE INDEX [idx_sys_office_cc] ON [js_sys_office] ([corp_code]);
CREATE INDEX [idx_sys_office_pc] ON [js_sys_office] ([parent_code]);
CREATE INDEX [idx_sys_office_pcs] ON [js_sys_office] ([parent_codes]);
CREATE INDEX [idx_sys_office_status] ON [js_sys_office] ([status]);
CREATE INDEX [idx_sys_office_ot] ON [js_sys_office] ([office_type]);
CREATE INDEX [idx_sys_office_vc] ON [js_sys_office] ([view_code]);
CREATE INDEX [idx_sys_office_ts] ON [js_sys_office] ([tree_sort]);
CREATE INDEX [idx_sys_office_tss] ON [js_sys_office] ([tree_sorts]);
CREATE INDEX [idx_sys_post_cc] ON [js_sys_post] ([corp_code]);
CREATE INDEX [idx_sys_post_status] ON [js_sys_post] ([status]);
CREATE INDEX [idx_sys_post_ps] ON [js_sys_post] ([post_sort]);
CREATE INDEX [idx_sys_role_cc] ON [js_sys_role] ([corp_code]);
CREATE INDEX [idx_sys_role_is] ON [js_sys_role] ([is_sys]);
CREATE INDEX [idx_sys_role_status] ON [js_sys_role] ([status]);
CREATE INDEX [idx_sys_role_rs] ON [js_sys_role] ([role_sort]);
CREATE INDEX [idx_sys_role_fs_fc] ON [js_sys_role_field_scope] ([role_code]);
CREATE INDEX [idx_sys_role_fs_mc] ON [js_sys_role_field_scope] ([menu_code]);
CREATE INDEX [idx_sys_role_fs_st] ON [js_sys_role_field_scope] ([status]);
CREATE INDEX [idx_sys_role_fs_ec] ON [js_sys_role_field_scope] ([entity_class]);
CREATE INDEX [idx_sys_user_lc] ON [js_sys_user] ([login_code]);
CREATE INDEX [idx_sys_user_email] ON [js_sys_user] ([email]);
CREATE INDEX [idx_sys_user_mobile] ON [js_sys_user] ([mobile]);
CREATE INDEX [idx_sys_user_wo] ON [js_sys_user] ([wx_openid]);
CREATE INDEX [idx_sys_user_imei] ON [js_sys_user] ([mobile_imei]);
CREATE INDEX [idx_sys_user_rt] ON [js_sys_user] ([user_type]);
CREATE INDEX [idx_sys_user_rc] ON [js_sys_user] ([ref_code]);
CREATE INDEX [idx_sys_user_mt] ON [js_sys_user] ([mgr_type]);
CREATE INDEX [idx_sys_user_us] ON [js_sys_user] ([user_weight]);
CREATE INDEX [idx_sys_user_ud] ON [js_sys_user] ([update_date]);
CREATE INDEX [idx_sys_user_status] ON [js_sys_user] ([status]);
CREATE INDEX [idx_sys_user_cc] ON [js_sys_user] ([corp_code]);



