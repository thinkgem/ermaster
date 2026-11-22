
/* Drop Tables */

DROP TABLE form_def CASCADE CONSTRAINTS;
DROP TABLE form_entity_column CASCADE CONSTRAINTS;
DROP TABLE form_entity_join CASCADE CONSTRAINTS;
DROP TABLE form_entity_sub CASCADE CONSTRAINTS;
DROP TABLE form_query_button CASCADE CONSTRAINTS;
DROP TABLE form_query_column CASCADE CONSTRAINTS;
DROP TABLE form_query_join CASCADE CONSTRAINTS;
DROP TABLE form_query_where CASCADE CONSTRAINTS;
DROP TABLE form_query CASCADE CONSTRAINTS;
DROP TABLE form_entity CASCADE CONSTRAINTS;
DROP TABLE form_permi CASCADE CONSTRAINTS;
DROP TABLE form_permi_role CASCADE CONSTRAINTS;
DROP TABLE form_query_data_scope CASCADE CONSTRAINTS;
DROP TABLE form_query_permi CASCADE CONSTRAINTS;
DROP TABLE form_query_permi_role CASCADE CONSTRAINTS;
DROP TABLE form_query_role CASCADE CONSTRAINTS;
DROP TABLE form_script CASCADE CONSTRAINTS;
DROP TABLE form_serial_num CASCADE CONSTRAINTS;
DROP TABLE form_serial_num_data CASCADE CONSTRAINTS;




/* Create Tables */

-- 表单定义信息表
CREATE TABLE form_def
(
	form_id varchar2(64) NOT NULL,
	entity_id varchar2(64) NOT NULL,
	form_key varchar2(64) NOT NULL,
	form_name varchar2(200) NOT NULL,
	form_title varchar2(200) NOT NULL,
	form_category varchar2(64) NOT NULL,
	form_type char(1) NOT NULL,
	layout_type char(1) NOT NULL,
	form_content clob,
	ext_groovy clob,
	ext_css clob,
	ext_js clob,
	save_before_js clob,
	save_after_js clob,
	save_before_groovy clob,
	save_after_groovy clob,
	is_main_version char(1),
	form_version number(8,0),
	remarks nvarchar2(255),
	create_by varchar2(64) NOT NULL,
	create_date timestamp NOT NULL,
	update_by varchar2(64) NOT NULL,
	update_date timestamp NOT NULL,
	status char(1) DEFAULT '0' NOT NULL,
	PRIMARY KEY (form_id)
);


-- 业务实体表
CREATE TABLE form_entity
(
	entity_id varchar2(64) NOT NULL,
	table_name varchar2(64),
	entity_name varchar2(200) NOT NULL,
	form_category varchar2(64) NOT NULL,
	remarks nvarchar2(255),
	create_by varchar2(64) NOT NULL,
	create_date timestamp NOT NULL,
	update_by varchar2(64) NOT NULL,
	update_date timestamp NOT NULL,
	status char(1) DEFAULT '0' NOT NULL,
	PRIMARY KEY (entity_id)
);


-- 表单定义字段表
CREATE TABLE form_entity_column
(
	id varchar2(64) NOT NULL,
	entity_id varchar2(64) NOT NULL,
	entity_sub_id varchar2(64),
	column_name varchar2(64) NOT NULL,
	show_type varchar2(5),
	show_options varchar2(2000),
	default_value varchar2(2000),
	default_value_is_script char(1),
	valid_type varchar2(100),
	valid_regx varchar2(500),
	css_class varchar2(500),
	css_style varchar2(500),
	is_virtual char(1),
	table_name varchar2(64),
	table_by_name varchar2(20),
	column_comment varchar2(200),
	PRIMARY KEY (id)
);


-- 业务查询关联表
CREATE TABLE form_entity_join
(
	id varchar2(64) NOT NULL,
	entity_id varchar2(64) NOT NULL,
	entity_sub_id varchar2(64),
	join_type varchar2(10) NOT NULL,
	join_table_name varchar2(64) NOT NULL,
	join_table_pk varchar2(64) NOT NULL,
	main_table_fk varchar2(64) NOT NULL,
	table_sort number(8,0),
	return_options varchar2(2000),
	PRIMARY KEY (id)
);


-- 业务实体副表
CREATE TABLE form_entity_sub
(
	entity_sub_id varchar2(64) NOT NULL,
	entity_id varchar2(64) NOT NULL,
	join_type varchar2(10) NOT NULL,
	sub_table_name varchar2(64) NOT NULL,
	sub_table_fk varchar2(64) NOT NULL,
	table_sort number(8,0) NOT NULL,
	PRIMARY KEY (entity_sub_id)
);


-- 表单定义权限表
CREATE TABLE form_permi
(
	permi_id varchar2(64) NOT NULL,
	entity_id varchar2(64) NOT NULL,
	permi_key varchar2(64) NOT NULL,
	permi_name nvarchar2(100),
	permi_config clob,
	PRIMARY KEY (permi_id)
);


-- 表单定义权限角色表
CREATE TABLE form_permi_role
(
	permi_key varchar2(64) NOT NULL,
	role_code varchar2(64) NOT NULL,
	permi_role_config clob,
	PRIMARY KEY (permi_key, role_code)
);


-- 表单定义查询表
CREATE TABLE form_query
(
	query_id varchar2(64) NOT NULL,
	entity_id varchar2(64) NOT NULL,
	query_key varchar2(64) NOT NULL,
	query_name varchar2(200),
	query_title varchar2(200),
	category_code varchar2(64) NOT NULL,
	query_order_by varchar2(200),
	query_options varchar2(2000),
	top_btn_options varchar2(2000),
	data_grid_options varchar2(2000),
	is_main_version char(1),
	query_version number(8,0),
	ext_groovy clob,
	ext_css clob,
	ext_js clob,
	query_generation_type char(1),
	remarks nvarchar2(255),
	create_by varchar2(64) NOT NULL,
	create_date timestamp NOT NULL,
	update_by varchar2(64) NOT NULL,
	update_date timestamp NOT NULL,
	status char(1) DEFAULT '0' NOT NULL,
	PRIMARY KEY (query_id)
);


-- 查询列表按钮表
CREATE TABLE form_query_button
(
	id varchar2(64) NOT NULL,
	query_id varchar2(64) NOT NULL,
	btn_id varchar2(64) NOT NULL,
	btn_name varchar2(64) NOT NULL,
	btn_type char(1) NOT NULL,
	btn_sort number(8,0),
	btn_options varchar2(2000),
	is_sys char(1),
	PRIMARY KEY (id)
);


-- 查询列表列
CREATE TABLE form_query_column
(
	id varchar2(64) NOT NULL,
	query_id varchar2(64) NOT NULL,
	table_name varchar2(64),
	column_name varchar2(64) NOT NULL,
	column_comment nvarchar2(200),
	is_show char(1) NOT NULL,
	is_return char(1),
	column_sort number(8,0),
	show_options varchar2(2000),
	btn_options varchar2(500),
	waring_options varchar2(500),
	table_by_name varchar2(16),
	is_excel char(1),
	PRIMARY KEY (id)
);


-- 查询列表数据权限配置表
CREATE TABLE form_query_data_scope
(
	id varchar2(64) NOT NULL,
	query_id varchar2(64),
	ctrl_type varchar2(64),
	column_name varchar2(64),
	PRIMARY KEY (id)
);


-- 业务查询关联表
CREATE TABLE form_query_join
(
	id varchar2(64) NOT NULL,
	query_id varchar2(64) NOT NULL,
	join_type varchar2(10) NOT NULL,
	join_table_name varchar2(64) NOT NULL,
	join_table_pk varchar2(64) NOT NULL,
	main_table_fk varchar2(64) NOT NULL,
	table_sort number(8,0),
	return_options varchar2(2000),
	table_by_name varchar2(16),
	PRIMARY KEY (id)
);


-- 列表权限表
CREATE TABLE form_query_permi
(
	permi_id varchar2(64) NOT NULL,
	permi_key varchar2(64),
	permi_name nvarchar2(100),
	query_id varchar2(64),
	PRIMARY KEY (permi_id)
);


-- 查询列表角色权限配置表
CREATE TABLE form_query_permi_role
(
	permi_key varchar2(64),
	role_code varchar2(64),
	btn_config varchar2(1000),
	column_config varchar2(2000)
);


-- 表单定义查询角色表
CREATE TABLE form_query_role
(
	query_key varchar2(64) NOT NULL,
	role_code varchar2(64) NOT NULL,
	PRIMARY KEY (query_key, role_code)
);


-- 查询列表条件
CREATE TABLE form_query_where
(
	id varchar2(64) NOT NULL,
	query_id varchar2(64) NOT NULL,
	column_name varchar2(64) NOT NULL,
	oper varchar2(10) NOT NULL,
	is_new_line char(1) NOT NULL,
	show_width varchar2(10),
	where_sort number(8,0),
	table_name varchar2(64),
	PRIMARY KEY (id)
);


-- 脚本管理
CREATE TABLE form_script
(
	id varchar2(64) NOT NULL,
	script_language varchar2(30),
	script_type varchar2(20),
	script_name nvarchar2(100),
	script_content clob,
	remarks nvarchar2(255),
	create_by varchar2(64) NOT NULL,
	create_date timestamp NOT NULL,
	update_by varchar2(64) NOT NULL,
	update_date timestamp NOT NULL,
	status char(1) DEFAULT '0' NOT NULL,
	PRIMARY KEY (id)
);


-- 表单管理-流水号管理
CREATE TABLE form_serial_num
(
	id varchar2(64) NOT NULL,
	serial_name nvarchar2(50),
	serial_key varchar2(50),
	serial_rule varchar2(100),
	gen_type char(1),
	serial_length number,
	init_num number,
	step number,
	remarks nvarchar2(255),
	create_by varchar2(64) NOT NULL,
	create_date timestamp NOT NULL,
	update_by varchar2(64) NOT NULL,
	update_date timestamp NOT NULL,
	status char(1) DEFAULT '0' NOT NULL,
	PRIMARY KEY (id)
);


-- 流水号数据表
CREATE TABLE form_serial_num_data
(
	id varchar2(64) NOT NULL,
	form_id varchar2(64),
	serial_num varchar2(100),
	gen_type char(1),
	remarks nvarchar2(255),
	create_by varchar2(64) NOT NULL,
	create_date timestamp NOT NULL,
	update_by varchar2(64) NOT NULL,
	update_date timestamp NOT NULL,
	status char(1) DEFAULT '0' NOT NULL,
	PRIMARY KEY (id)
);



/* Comments */

COMMENT ON TABLE form_def IS '表单定义信息表';
COMMENT ON COLUMN form_def.form_id IS '表单编号';
COMMENT ON COLUMN form_def.entity_id IS '实体编号';
COMMENT ON COLUMN form_def.form_key IS '表单KEY';
COMMENT ON COLUMN form_def.form_name IS '表单名称';
COMMENT ON COLUMN form_def.form_title IS '表单标题';
COMMENT ON COLUMN form_def.form_category IS '表单分类';
COMMENT ON COLUMN form_def.form_type IS '表单类型（PC、手机）';
COMMENT ON COLUMN form_def.layout_type IS '布局方式（UEditor、拖拽布局）';
COMMENT ON COLUMN form_def.form_content IS '表单渲染内容';
COMMENT ON COLUMN form_def.ext_groovy IS '增强Groovy（页面显示前执行）';
COMMENT ON COLUMN form_def.ext_css IS '增强CSS样式（表单/列表前）';
COMMENT ON COLUMN form_def.ext_js IS '增强JS脚本（表单/列表后）';
COMMENT ON COLUMN form_def.save_before_js IS '保存前执行JS';
COMMENT ON COLUMN form_def.save_after_js IS '保存后执行JS';
COMMENT ON COLUMN form_def.save_before_groovy IS '保存前执行Groovy';
COMMENT ON COLUMN form_def.save_after_groovy IS '保存后执行Groovy';
COMMENT ON COLUMN form_def.is_main_version IS '是否是主版本';
COMMENT ON COLUMN form_def.form_version IS '表单版本号';
COMMENT ON COLUMN form_def.remarks IS '备注信息';
COMMENT ON COLUMN form_def.create_by IS '创建者';
COMMENT ON COLUMN form_def.create_date IS '创建时间';
COMMENT ON COLUMN form_def.update_by IS '更新者';
COMMENT ON COLUMN form_def.update_date IS '更新时间';
COMMENT ON COLUMN form_def.status IS '状态（0正常 1删除 2停用）';
COMMENT ON TABLE form_entity IS '业务实体表';
COMMENT ON COLUMN form_entity.entity_id IS '实体编号';
COMMENT ON COLUMN form_entity.table_name IS '物理表名';
COMMENT ON COLUMN form_entity.entity_name IS '业务实体名称';
COMMENT ON COLUMN form_entity.form_category IS '表单分类';
COMMENT ON COLUMN form_entity.remarks IS '备注信息';
COMMENT ON COLUMN form_entity.create_by IS '创建者';
COMMENT ON COLUMN form_entity.create_date IS '创建时间';
COMMENT ON COLUMN form_entity.update_by IS '更新者';
COMMENT ON COLUMN form_entity.update_date IS '更新时间';
COMMENT ON COLUMN form_entity.status IS '状态（0正常 1删除 2停用）';
COMMENT ON TABLE form_entity_column IS '表单定义字段表';
COMMENT ON COLUMN form_entity_column.id IS '编号';
COMMENT ON COLUMN form_entity_column.entity_id IS '实体编号';
COMMENT ON COLUMN form_entity_column.entity_sub_id IS '副表编号';
COMMENT ON COLUMN form_entity_column.column_name IS '列名';
COMMENT ON COLUMN form_entity_column.show_type IS '控件显示类型';
COMMENT ON COLUMN form_entity_column.show_options IS '显示类型选项';
COMMENT ON COLUMN form_entity_column.default_value IS '默认值';
COMMENT ON COLUMN form_entity_column.default_value_is_script IS '默认值是否是脚本';
COMMENT ON COLUMN form_entity_column.valid_type IS '字段验证类型';
COMMENT ON COLUMN form_entity_column.valid_regx IS '验证正则表达式';
COMMENT ON COLUMN form_entity_column.css_class IS 'CSS类名';
COMMENT ON COLUMN form_entity_column.css_style IS 'CSS样式';
COMMENT ON COLUMN form_entity_column.is_virtual IS '是否虚拟字段';
COMMENT ON COLUMN form_entity_column.table_name IS '表名';
COMMENT ON COLUMN form_entity_column.table_by_name IS '表别名';
COMMENT ON COLUMN form_entity_column.column_comment IS '字段描述';
COMMENT ON TABLE form_entity_join IS '业务查询关联表';
COMMENT ON COLUMN form_entity_join.id IS '编号';
COMMENT ON COLUMN form_entity_join.entity_id IS '实体编号';
COMMENT ON COLUMN form_entity_join.entity_sub_id IS '副表编号';
COMMENT ON COLUMN form_entity_join.join_type IS '关联类型（join/leftjoin)';
COMMENT ON COLUMN form_entity_join.join_table_name IS '副表表名';
COMMENT ON COLUMN form_entity_join.join_table_pk IS '副表外键';
COMMENT ON COLUMN form_entity_join.main_table_fk IS '主表主键';
COMMENT ON COLUMN form_entity_join.table_sort IS '排列序号';
COMMENT ON COLUMN form_entity_join.return_options IS '返回值';
COMMENT ON TABLE form_entity_sub IS '业务实体副表';
COMMENT ON COLUMN form_entity_sub.entity_sub_id IS '副表编号';
COMMENT ON COLUMN form_entity_sub.entity_id IS '实体编号';
COMMENT ON COLUMN form_entity_sub.join_type IS '关联关系';
COMMENT ON COLUMN form_entity_sub.sub_table_name IS '副表表名';
COMMENT ON COLUMN form_entity_sub.sub_table_fk IS '副表外键';
COMMENT ON COLUMN form_entity_sub.table_sort IS '排列序号';
COMMENT ON TABLE form_permi IS '表单定义权限表';
COMMENT ON COLUMN form_permi.permi_id IS '权限编号';
COMMENT ON COLUMN form_permi.entity_id IS '业务实体id';
COMMENT ON COLUMN form_permi.permi_key IS '权限Key';
COMMENT ON COLUMN form_permi.permi_name IS '权限名称';
COMMENT ON COLUMN form_permi.permi_config IS '权限配置信息';
COMMENT ON TABLE form_permi_role IS '表单定义权限角色表';
COMMENT ON COLUMN form_permi_role.permi_key IS '表单权限KEY';
COMMENT ON COLUMN form_permi_role.role_code IS '角色编号';
COMMENT ON COLUMN form_permi_role.permi_role_config IS '角色配置信息';
COMMENT ON TABLE form_query IS '表单定义查询表';
COMMENT ON COLUMN form_query.query_id IS '查询列表编号';
COMMENT ON COLUMN form_query.entity_id IS '实体编号';
COMMENT ON COLUMN form_query.query_key IS '查询KEY';
COMMENT ON COLUMN form_query.query_name IS '查询名称';
COMMENT ON COLUMN form_query.query_title IS '查询列表标题';
COMMENT ON COLUMN form_query.category_code IS '分类编码';
COMMENT ON COLUMN form_query.query_order_by IS '列表默认排序';
COMMENT ON COLUMN form_query.query_options IS '查询附加选项';
COMMENT ON COLUMN form_query.top_btn_options IS '顶部按钮选项';
COMMENT ON COLUMN form_query.data_grid_options IS '表格附加选项';
COMMENT ON COLUMN form_query.is_main_version IS '是否是主版本';
COMMENT ON COLUMN form_query.query_version IS '查询列表版本号';
COMMENT ON COLUMN form_query.ext_groovy IS '增强Groovy（页面显示前执行）';
COMMENT ON COLUMN form_query.ext_css IS '增强CSS样式（表单/列表前）';
COMMENT ON COLUMN form_query.ext_js IS '增强JS脚本（表单/列表后）';
COMMENT ON COLUMN form_query.query_generation_type IS '列表生成类型';
COMMENT ON COLUMN form_query.remarks IS '备注信息';
COMMENT ON COLUMN form_query.create_by IS '创建者';
COMMENT ON COLUMN form_query.create_date IS '创建时间';
COMMENT ON COLUMN form_query.update_by IS '更新者';
COMMENT ON COLUMN form_query.update_date IS '更新时间';
COMMENT ON COLUMN form_query.status IS '状态（0正常 1删除 2停用）';
COMMENT ON TABLE form_query_button IS '查询列表按钮表';
COMMENT ON COLUMN form_query_button.id IS '编号';
COMMENT ON COLUMN form_query_button.query_id IS '查询列表编号';
COMMENT ON COLUMN form_query_button.btn_id IS '按钮id';
COMMENT ON COLUMN form_query_button.btn_name IS '按钮名称';
COMMENT ON COLUMN form_query_button.btn_type IS '按钮类型：0:顶部，1:操作';
COMMENT ON COLUMN form_query_button.btn_sort IS '按钮排序';
COMMENT ON COLUMN form_query_button.btn_options IS '选项';
COMMENT ON COLUMN form_query_button.is_sys IS '是否默认 0:是 1：否';
COMMENT ON TABLE form_query_column IS '查询列表列';
COMMENT ON COLUMN form_query_column.id IS '编号';
COMMENT ON COLUMN form_query_column.query_id IS '查询列表编号';
COMMENT ON COLUMN form_query_column.table_name IS '所属表名';
COMMENT ON COLUMN form_query_column.column_name IS '列名';
COMMENT ON COLUMN form_query_column.column_comment IS '列描述';
COMMENT ON COLUMN form_query_column.is_show IS '是否在列表中显示';
COMMENT ON COLUMN form_query_column.is_return IS '是否是返回值';
COMMENT ON COLUMN form_query_column.column_sort IS '列排序';
COMMENT ON COLUMN form_query_column.show_options IS '列显示选项';
COMMENT ON COLUMN form_query_column.btn_options IS '操作按钮选项';
COMMENT ON COLUMN form_query_column.waring_options IS '预警选项';
COMMENT ON COLUMN form_query_column.table_by_name IS '表别名';
COMMENT ON COLUMN form_query_column.is_excel IS '是否导入导出 ';
COMMENT ON TABLE form_query_data_scope IS '查询列表数据权限配置表';
COMMENT ON COLUMN form_query_data_scope.id IS '编号';
COMMENT ON COLUMN form_query_data_scope.query_id IS '查询列表编号';
COMMENT ON COLUMN form_query_data_scope.ctrl_type IS '类型';
COMMENT ON COLUMN form_query_data_scope.column_name IS '权限列名';
COMMENT ON TABLE form_query_join IS '业务查询关联表';
COMMENT ON COLUMN form_query_join.id IS '编号';
COMMENT ON COLUMN form_query_join.query_id IS '查询列表编号';
COMMENT ON COLUMN form_query_join.join_type IS '关联类型（join/leftjoin)';
COMMENT ON COLUMN form_query_join.join_table_name IS '副表表名';
COMMENT ON COLUMN form_query_join.join_table_pk IS '副表外键';
COMMENT ON COLUMN form_query_join.main_table_fk IS '主表主键';
COMMENT ON COLUMN form_query_join.table_sort IS '排列序号';
COMMENT ON COLUMN form_query_join.return_options IS '返回值';
COMMENT ON COLUMN form_query_join.table_by_name IS '表别名';
COMMENT ON TABLE form_query_permi IS '列表权限表';
COMMENT ON COLUMN form_query_permi.permi_id IS '权限编号';
COMMENT ON COLUMN form_query_permi.permi_key IS '权限Key';
COMMENT ON COLUMN form_query_permi.permi_name IS '权限名称';
COMMENT ON COLUMN form_query_permi.query_id IS '查询列表编号';
COMMENT ON TABLE form_query_permi_role IS '查询列表角色权限配置表';
COMMENT ON COLUMN form_query_permi_role.permi_key IS '权限Key';
COMMENT ON COLUMN form_query_permi_role.role_code IS '角色编号';
COMMENT ON COLUMN form_query_permi_role.btn_config IS '按钮配置';
COMMENT ON COLUMN form_query_permi_role.column_config IS '列表列权限配置';
COMMENT ON TABLE form_query_role IS '表单定义查询角色表';
COMMENT ON COLUMN form_query_role.query_key IS '表单查询KEY';
COMMENT ON COLUMN form_query_role.role_code IS '角色编号';
COMMENT ON TABLE form_query_where IS '查询列表条件';
COMMENT ON COLUMN form_query_where.id IS '编号';
COMMENT ON COLUMN form_query_where.query_id IS '查询列表编号';
COMMENT ON COLUMN form_query_where.column_name IS '列名';
COMMENT ON COLUMN form_query_where.oper IS '操作符';
COMMENT ON COLUMN form_query_where.is_new_line IS '是否新行';
COMMENT ON COLUMN form_query_where.show_width IS '控件宽度';
COMMENT ON COLUMN form_query_where.where_sort IS '条件排序号';
COMMENT ON COLUMN form_query_where.table_name IS '所属表名';
COMMENT ON TABLE form_script IS '脚本管理';
COMMENT ON COLUMN form_script.id IS '编号';
COMMENT ON COLUMN form_script.script_language IS '脚本语言';
COMMENT ON COLUMN form_script.script_type IS '脚本类别';
COMMENT ON COLUMN form_script.script_name IS '脚本名称';
COMMENT ON COLUMN form_script.script_content IS '脚本内容';
COMMENT ON COLUMN form_script.remarks IS '备注信息';
COMMENT ON COLUMN form_script.create_by IS '创建者';
COMMENT ON COLUMN form_script.create_date IS '创建时间';
COMMENT ON COLUMN form_script.update_by IS '更新者';
COMMENT ON COLUMN form_script.update_date IS '更新时间';
COMMENT ON COLUMN form_script.status IS '状态（0正常 1删除 2停用）';
COMMENT ON TABLE form_serial_num IS '表单管理-流水号管理';
COMMENT ON COLUMN form_serial_num.id IS '主键';
COMMENT ON COLUMN form_serial_num.serial_name IS '流水号名称';
COMMENT ON COLUMN form_serial_num.serial_key IS '流水号标识';
COMMENT ON COLUMN form_serial_num.serial_rule IS '流水号规则';
COMMENT ON COLUMN form_serial_num.gen_type IS '生成类型';
COMMENT ON COLUMN form_serial_num.serial_length IS '流水号长度';
COMMENT ON COLUMN form_serial_num.init_num IS '流水号初始值';
COMMENT ON COLUMN form_serial_num.step IS '步长';
COMMENT ON COLUMN form_serial_num.remarks IS '备注信息';
COMMENT ON COLUMN form_serial_num.create_by IS '创建者';
COMMENT ON COLUMN form_serial_num.create_date IS '创建时间';
COMMENT ON COLUMN form_serial_num.update_by IS '更新者';
COMMENT ON COLUMN form_serial_num.update_date IS '更新时间';
COMMENT ON COLUMN form_serial_num.status IS '状态（0正常 1删除 2停用）';
COMMENT ON TABLE form_serial_num_data IS '流水号数据表';
COMMENT ON COLUMN form_serial_num_data.id IS '主键';
COMMENT ON COLUMN form_serial_num_data.form_id IS '表单id';
COMMENT ON COLUMN form_serial_num_data.serial_num IS '流水号';
COMMENT ON COLUMN form_serial_num_data.gen_type IS '生成类型';
COMMENT ON COLUMN form_serial_num_data.remarks IS '备注信息';
COMMENT ON COLUMN form_serial_num_data.create_by IS '创建者';
COMMENT ON COLUMN form_serial_num_data.create_date IS '创建时间';
COMMENT ON COLUMN form_serial_num_data.update_by IS '更新者';
COMMENT ON COLUMN form_serial_num_data.update_date IS '更新时间';
COMMENT ON COLUMN form_serial_num_data.status IS '状态（0正常 1删除 2停用）';



