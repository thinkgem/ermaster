SET SESSION FOREIGN_KEY_CHECKS=0;

/* Drop Tables */

DROP TABLE IF EXISTS form_def;
DROP TABLE IF EXISTS form_entity_column;
DROP TABLE IF EXISTS form_entity_join;
DROP TABLE IF EXISTS form_entity_sub;
DROP TABLE IF EXISTS form_query_button;
DROP TABLE IF EXISTS form_query_column;
DROP TABLE IF EXISTS form_query_join;
DROP TABLE IF EXISTS form_query_where;
DROP TABLE IF EXISTS form_query;
DROP TABLE IF EXISTS form_entity;
DROP TABLE IF EXISTS form_permi;
DROP TABLE IF EXISTS form_permi_role;
DROP TABLE IF EXISTS form_query_data_scope;
DROP TABLE IF EXISTS form_query_permi;
DROP TABLE IF EXISTS form_query_permi_role;
DROP TABLE IF EXISTS form_query_role;
DROP TABLE IF EXISTS form_script;
DROP TABLE IF EXISTS form_serial_num;
DROP TABLE IF EXISTS form_serial_num_data;




/* Create Tables */

-- 表单定义信息表
CREATE TABLE form_def
(
	form_id varchar(64) NOT NULL COMMENT '表单编号',
	entity_id varchar(64) NOT NULL COMMENT '实体编号',
	form_key varchar(64) NOT NULL COMMENT '表单KEY',
	form_name varchar(200) NOT NULL COMMENT '表单名称',
	form_title varchar(200) NOT NULL COMMENT '表单标题',
	form_category varchar(64) NOT NULL COMMENT '表单分类',
	form_type char(1) NOT NULL COMMENT '表单类型（PC、手机）',
	layout_type char(1) NOT NULL COMMENT '布局方式（UEditor、拖拽布局）',
	form_content text COMMENT '表单渲染内容',
	ext_groovy text COMMENT '增强Groovy（页面显示前执行）',
	ext_css text COMMENT '增强CSS样式（表单/列表前）',
	ext_js text COMMENT '增强JS脚本（表单/列表后）',
	save_before_js text COMMENT '保存前执行JS',
	save_after_js text COMMENT '保存后执行JS',
	save_before_groovy text COMMENT '保存前执行Groovy',
	save_after_groovy text COMMENT '保存后执行Groovy',
	is_main_version char(1) COMMENT '是否是主版本',
	form_version decimal(8,0) COMMENT '表单版本号',
	remarks varchar(255) COMMENT '备注信息',
	create_by varchar(64) NOT NULL COMMENT '创建者',
	create_date timestamp NOT NULL COMMENT '创建时间',
	update_by varchar(64) NOT NULL COMMENT '更新者',
	update_date timestamp NOT NULL COMMENT '更新时间',
	status char(1) DEFAULT '0' NOT NULL COMMENT '状态（0正常 1删除 2停用）',
	PRIMARY KEY (form_id)
) COMMENT = '表单定义信息表';


-- 业务实体表
CREATE TABLE form_entity
(
	entity_id varchar(64) NOT NULL COMMENT '实体编号',
	table_name varchar(64) COMMENT '物理表名',
	entity_name varchar(200) NOT NULL COMMENT '业务实体名称',
	form_category varchar(64) NOT NULL COMMENT '表单分类',
	remarks varchar(255) COMMENT '备注信息',
	create_by varchar(64) NOT NULL COMMENT '创建者',
	create_date timestamp NOT NULL COMMENT '创建时间',
	update_by varchar(64) NOT NULL COMMENT '更新者',
	update_date timestamp NOT NULL COMMENT '更新时间',
	status char(1) DEFAULT '0' NOT NULL COMMENT '状态（0正常 1删除 2停用）',
	PRIMARY KEY (entity_id)
) COMMENT = '业务实体表';


-- 表单定义字段表
CREATE TABLE form_entity_column
(
	id varchar(64) NOT NULL COMMENT '编号',
	entity_id varchar(64) NOT NULL COMMENT '实体编号',
	entity_sub_id varchar(64) COMMENT '副表编号',
	column_name varchar(64) NOT NULL COMMENT '列名',
	show_type varchar(5) COMMENT '控件显示类型',
	show_options varchar(2000) COMMENT '显示类型选项',
	default_value varchar(2000) COMMENT '默认值',
	default_value_is_script char(1) COMMENT '默认值是否是脚本',
	valid_type varchar(100) COMMENT '字段验证类型',
	valid_regx varchar(500) COMMENT '验证正则表达式',
	css_class varchar(500) COMMENT 'CSS类名',
	css_style varchar(500) COMMENT 'CSS样式',
	is_virtual char(1) COMMENT '是否虚拟字段',
	table_name varchar(64) COMMENT '表名',
	table_by_name varchar(20) COMMENT '表别名',
	column_comment varchar(200) COMMENT '字段描述',
	PRIMARY KEY (id)
) COMMENT = '表单定义字段表';


-- 业务查询关联表
CREATE TABLE form_entity_join
(
	id varchar(64) NOT NULL COMMENT '编号',
	entity_id varchar(64) NOT NULL COMMENT '实体编号',
	entity_sub_id varchar(64) COMMENT '副表编号',
	join_type varchar(10) NOT NULL COMMENT '关联类型（join/leftjoin)',
	join_table_name varchar(64) NOT NULL COMMENT '副表表名',
	join_table_pk varchar(64) NOT NULL COMMENT '副表外键',
	main_table_fk varchar(64) NOT NULL COMMENT '主表主键',
	table_sort decimal(8,0) COMMENT '排列序号',
	return_options varchar(2000) COMMENT '返回值',
	PRIMARY KEY (id)
) COMMENT = '业务查询关联表';


-- 业务实体副表
CREATE TABLE form_entity_sub
(
	entity_sub_id varchar(64) NOT NULL COMMENT '副表编号',
	entity_id varchar(64) NOT NULL COMMENT '实体编号',
	join_type varchar(10) NOT NULL COMMENT '关联关系',
	sub_table_name varchar(64) NOT NULL COMMENT '副表表名',
	sub_table_fk varchar(64) NOT NULL COMMENT '副表外键',
	table_sort decimal(8,0) NOT NULL COMMENT '排列序号',
	PRIMARY KEY (entity_sub_id)
) COMMENT = '业务实体副表';


-- 表单定义权限表
CREATE TABLE form_permi
(
	permi_id varchar(64) NOT NULL COMMENT '权限编号',
	entity_id varchar(64) NOT NULL COMMENT '业务实体id',
	permi_key varchar(64) NOT NULL COMMENT '权限Key',
	permi_name varchar(100) COMMENT '权限名称',
	permi_config text COMMENT '权限配置信息',
	PRIMARY KEY (permi_id)
) COMMENT = '表单定义权限表';


-- 表单定义权限角色表
CREATE TABLE form_permi_role
(
	permi_key varchar(64) NOT NULL COMMENT '表单权限KEY',
	role_code varchar(64) NOT NULL COMMENT '角色编号',
	permi_role_config text COMMENT '角色配置信息',
	PRIMARY KEY (permi_key, role_code)
) COMMENT = '表单定义权限角色表';


-- 表单定义查询表
CREATE TABLE form_query
(
	query_id varchar(64) NOT NULL COMMENT '查询列表编号',
	entity_id varchar(64) NOT NULL COMMENT '实体编号',
	query_key varchar(64) NOT NULL COMMENT '查询KEY',
	query_name varchar(200) COMMENT '查询名称',
	query_title varchar(200) COMMENT '查询列表标题',
	category_code varchar(64) NOT NULL COMMENT '分类编码',
	query_order_by varchar(200) COMMENT '列表默认排序',
	query_options varchar(2000) COMMENT '查询附加选项',
	top_btn_options varchar(2000) COMMENT '顶部按钮选项',
	data_grid_options varchar(2000) COMMENT '表格附加选项',
	is_main_version char(1) COMMENT '是否是主版本',
	query_version decimal(8,0) COMMENT '查询列表版本号',
	ext_groovy text COMMENT '增强Groovy（页面显示前执行）',
	ext_css text COMMENT '增强CSS样式（表单/列表前）',
	ext_js text COMMENT '增强JS脚本（表单/列表后）',
	query_generation_type char(1) COMMENT '列表生成类型',
	remarks varchar(255) COMMENT '备注信息',
	create_by varchar(64) NOT NULL COMMENT '创建者',
	create_date timestamp NOT NULL COMMENT '创建时间',
	update_by varchar(64) NOT NULL COMMENT '更新者',
	update_date timestamp NOT NULL COMMENT '更新时间',
	status char(1) DEFAULT '0' NOT NULL COMMENT '状态（0正常 1删除 2停用）',
	PRIMARY KEY (query_id)
) COMMENT = '表单定义查询表';


-- 查询列表按钮表
CREATE TABLE form_query_button
(
	id varchar(64) NOT NULL COMMENT '编号',
	query_id varchar(64) NOT NULL COMMENT '查询列表编号',
	btn_id varchar(64) NOT NULL COMMENT '按钮id',
	btn_name varchar(64) NOT NULL COMMENT '按钮名称',
	btn_type char(1) NOT NULL COMMENT '按钮类型：0:顶部，1:操作',
	btn_sort decimal(8,0) COMMENT '按钮排序',
	btn_options varchar(2000) COMMENT '选项',
	is_sys char(1) COMMENT '是否默认 0:是 1：否',
	PRIMARY KEY (id)
) COMMENT = '查询列表按钮表';


-- 查询列表列
CREATE TABLE form_query_column
(
	id varchar(64) NOT NULL COMMENT '编号',
	query_id varchar(64) NOT NULL COMMENT '查询列表编号',
	table_name varchar(64) COMMENT '所属表名',
	column_name varchar(64) NOT NULL COMMENT '列名',
	column_comment varchar(200) COMMENT '列描述',
	is_show char(1) NOT NULL COMMENT '是否在列表中显示',
	is_return char(1) COMMENT '是否是返回值',
	column_sort decimal(8,0) COMMENT '列排序',
	show_options varchar(2000) COMMENT '列显示选项',
	btn_options varchar(500) COMMENT '操作按钮选项',
	waring_options varchar(500) COMMENT '预警选项',
	table_by_name varchar(16) COMMENT '表别名',
	is_excel char(1) COMMENT '是否导入导出 ',
	PRIMARY KEY (id)
) COMMENT = '查询列表列';


-- 查询列表数据权限配置表
CREATE TABLE form_query_data_scope
(
	id varchar(64) NOT NULL COMMENT '编号',
	query_id varchar(64) COMMENT '查询列表编号',
	ctrl_type varchar(64) COMMENT '类型',
	column_name varchar(64) COMMENT '权限列名',
	PRIMARY KEY (id)
) COMMENT = '查询列表数据权限配置表';


-- 业务查询关联表
CREATE TABLE form_query_join
(
	id varchar(64) NOT NULL COMMENT '编号',
	query_id varchar(64) NOT NULL COMMENT '查询列表编号',
	join_type varchar(10) NOT NULL COMMENT '关联类型（join/leftjoin)',
	join_table_name varchar(64) NOT NULL COMMENT '副表表名',
	join_table_pk varchar(64) NOT NULL COMMENT '副表外键',
	main_table_fk varchar(64) NOT NULL COMMENT '主表主键',
	table_sort decimal(8,0) COMMENT '排列序号',
	return_options varchar(2000) COMMENT '返回值',
	table_by_name varchar(16) COMMENT '表别名',
	PRIMARY KEY (id)
) COMMENT = '业务查询关联表';


-- 列表权限表
CREATE TABLE form_query_permi
(
	permi_id varchar(64) NOT NULL COMMENT '权限编号',
	permi_key varchar(64) COMMENT '权限Key',
	permi_name varchar(100) COMMENT '权限名称',
	query_id varchar(64) COMMENT '查询列表编号',
	PRIMARY KEY (permi_id)
) COMMENT = '列表权限表';


-- 查询列表角色权限配置表
CREATE TABLE form_query_permi_role
(
	permi_key varchar(64) COMMENT '权限Key',
	role_code varchar(64) COMMENT '角色编号',
	btn_config varchar(1000) COMMENT '按钮配置',
	column_config varchar(2000) COMMENT '列表列权限配置'
) COMMENT = '查询列表角色权限配置表';


-- 表单定义查询角色表
CREATE TABLE form_query_role
(
	query_key varchar(64) NOT NULL COMMENT '表单查询KEY',
	role_code varchar(64) NOT NULL COMMENT '角色编号',
	PRIMARY KEY (query_key, role_code)
) COMMENT = '表单定义查询角色表';


-- 查询列表条件
CREATE TABLE form_query_where
(
	id varchar(64) NOT NULL COMMENT '编号',
	query_id varchar(64) NOT NULL COMMENT '查询列表编号',
	column_name varchar(64) NOT NULL COMMENT '列名',
	oper varchar(10) NOT NULL COMMENT '操作符',
	is_new_line char(1) NOT NULL COMMENT '是否新行',
	show_width varchar(10) COMMENT '控件宽度',
	where_sort decimal(8,0) COMMENT '条件排序号',
	table_name varchar(64) COMMENT '所属表名',
	PRIMARY KEY (id)
) COMMENT = '查询列表条件';


-- 脚本管理
CREATE TABLE form_script
(
	id varchar(64) NOT NULL COMMENT '编号',
	script_language varchar(30) COMMENT '脚本语言',
	script_type varchar(20) COMMENT '脚本类别',
	script_name varchar(100) COMMENT '脚本名称',
	script_content text COMMENT '脚本内容',
	remarks varchar(255) COMMENT '备注信息',
	create_by varchar(64) NOT NULL COMMENT '创建者',
	create_date timestamp NOT NULL COMMENT '创建时间',
	update_by varchar(64) NOT NULL COMMENT '更新者',
	update_date timestamp NOT NULL COMMENT '更新时间',
	status char(1) DEFAULT '0' NOT NULL COMMENT '状态（0正常 1删除 2停用）',
	PRIMARY KEY (id)
) COMMENT = '脚本管理';


-- 表单管理-流水号管理
CREATE TABLE form_serial_num
(
	id varchar(64) NOT NULL COMMENT '主键',
	serial_name varchar(50) COMMENT '流水号名称',
	serial_key varchar(50) COMMENT '流水号标识',
	serial_rule varchar(100) COMMENT '流水号规则',
	gen_type char(1) COMMENT '生成类型',
	serial_length decimal COMMENT '流水号长度',
	init_num decimal COMMENT '流水号初始值',
	step decimal COMMENT '步长',
	remarks varchar(255) COMMENT '备注信息',
	create_by varchar(64) NOT NULL COMMENT '创建者',
	create_date timestamp NOT NULL COMMENT '创建时间',
	update_by varchar(64) NOT NULL COMMENT '更新者',
	update_date timestamp NOT NULL COMMENT '更新时间',
	status char(1) DEFAULT '0' NOT NULL COMMENT '状态（0正常 1删除 2停用）',
	PRIMARY KEY (id)
) COMMENT = '表单管理-流水号管理';


-- 流水号数据表
CREATE TABLE form_serial_num_data
(
	id varchar(64) NOT NULL COMMENT '主键',
	form_id varchar(64) COMMENT '表单id',
	serial_num varchar(100) COMMENT '流水号',
	gen_type char(1) COMMENT '生成类型',
	remarks varchar(255) COMMENT '备注信息',
	create_by varchar(64) NOT NULL COMMENT '创建者',
	create_date timestamp NOT NULL COMMENT '创建时间',
	update_by varchar(64) NOT NULL COMMENT '更新者',
	update_date timestamp NOT NULL COMMENT '更新时间',
	status char(1) DEFAULT '0' NOT NULL COMMENT '状态（0正常 1删除 2停用）',
	PRIMARY KEY (id)
) COMMENT = '流水号数据表';



