
/* Drop Indexes */

DROP INDEX IF EXISTS idx_test_tree_code;



/* Drop Views */

DROP VIEW IF EXISTS v_test_tree;



/* Drop Tables */

DROP TABLE IF EXISTS test_data_child;
DROP TABLE IF EXISTS test_data;
DROP TABLE IF EXISTS test_tree;
DROP TABLE IF EXISTS TEST_UPPER;



/* Drop Sequences */

DROP SEQUENCE IF EXISTS seq_test;
DROP SEQUENCE IF EXISTS s1.seq_nocache;




/* Create Sequences */

-- 测试序列
CREATE SEQUENCE seq_test INCREMENT 1 MINVALUE 10 MAXVALUE 99999 START 100 CACHE 20 CYCLE;
CREATE SEQUENCE s1.seq_nocache INCREMENT 5 CACHE 50;



/* Create Tables */

-- 测试数据
CREATE TABLE test_data
(
	-- 编号
	id varchar(64) NOT NULL,
	-- 单行文本
	test_input varchar(200),
	-- 多行文本
	test_textarea varchar(200),
	-- 下拉框
	test_select varchar(10),
	-- 下拉多选
	test_select_multiple varchar(200),
	-- 单选框
	test_radio varchar(10),
	-- 复选框
	test_checkbox varchar(200),
	-- 日期选择
	test_date timestamp,
	-- 日期时间
	test_datetime timestamp,
	-- 用户选择
	test_user_code varchar(64),
	-- 机构选择
	test_office_code varchar(64),
	-- 区域选择
	test_area_code varchar(64),
	-- 区域名称
	test_area_name varchar(100),
	-- 状态（0正常 1删除 2停用）
	status char(1) DEFAULT '0' NOT NULL,
	-- 创建者
	create_by varchar(64) NOT NULL,
	-- 创建时间
	create_date timestamp NOT NULL,
	-- 更新者
	update_by varchar(64) NOT NULL,
	-- 更新时间
	update_date timestamp NOT NULL,
	-- 备注信息
	remarks varchar(500),
	PRIMARY KEY (id)
) WITHOUT OIDS;


-- 测试数据子表
CREATE TABLE test_data_child
(
	-- 编号
	id varchar(64) NOT NULL,
	-- 排序号
	test_sort int,
	-- 父表主键
	test_data_id varchar(64) NOT NULL,
	-- 单行文本
	test_input varchar(200),
	-- 多行文本
	test_textarea varchar(200),
	-- 下拉框
	test_select varchar(10),
	-- 下拉多选
	test_select_multiple varchar(200),
	-- 单选框
	test_radio varchar(10),
	-- 复选框
	test_checkbox varchar(200),
	-- 日期选择
	test_date timestamp,
	-- 日期时间
	test_datetime timestamp,
	-- 用户选择
	test_user_code varchar(64),
	-- 机构选择
	test_office_code varchar(64),
	-- 区域选择
	test_area_code varchar(64),
	-- 区域名称
	test_area_name varchar(100),
	PRIMARY KEY (id)
) WITHOUT OIDS;


-- 测试树表
CREATE TABLE test_tree
(
	-- 节点编码
	tree_code varchar(64) NOT NULL,
	-- 父级编号
	parent_code varchar(64) NOT NULL,
	-- 所有父级编号
	parent_codes varchar(767) NOT NULL,
	-- 排序号（升序）
	tree_sort decimal(10) NOT NULL,
	-- 所有排序号
	tree_sorts varchar(767) NOT NULL,
	-- 是否最末级
	tree_leaf char(1) NOT NULL,
	-- 层次级别
	tree_level decimal(4) NOT NULL,
	-- 全节点名
	tree_names varchar(767) NOT NULL,
	-- 节点名称
	tree_name varchar(200) NOT NULL,
	-- 状态（0正常 1删除 2停用）
	status char(1) DEFAULT '0' NOT NULL,
	-- 创建者
	create_by varchar(64) NOT NULL,
	-- 创建时间
	create_date timestamp NOT NULL,
	-- 更新者
	update_by varchar(64) NOT NULL,
	-- 更新时间
	update_date timestamp NOT NULL,
	-- 备注信息
	remarks varchar(500),
	PRIMARY KEY (tree_code)
) WITHOUT OIDS;


-- 大写表
CREATE TABLE TEST_UPPER
(
	-- 主键
	ID varchar(64) NOT NULL,
	-- 名称
	NAME varchar(200) NOT NULL,
	PRIMARY KEY (ID)
) WITHOUT OIDS;



/* Create Foreign Keys */

ALTER TABLE test_data_child
	ADD FOREIGN KEY (test_data_id)
	REFERENCES test_data (id)
	ON UPDATE RESTRICT
	ON DELETE RESTRICT
;



/* Create Views */

-- 视图说明
CREATE VIEW v_test_tree AS SELECT ID, NAME FROM TEST_TREE;



/* Create Indexes */

-- 索引说明
CREATE UNIQUE INDEX idx_test_tree_code ON test_tree (tree_code);



/* Comments */

COMMENT ON TABLE test_data IS '测试数据';
COMMENT ON COLUMN test_data.id IS '编号';
COMMENT ON COLUMN test_data.test_input IS '单行文本';
COMMENT ON COLUMN test_data.test_textarea IS '多行文本';
COMMENT ON COLUMN test_data.test_select IS '下拉框';
COMMENT ON COLUMN test_data.test_select_multiple IS '下拉多选';
COMMENT ON COLUMN test_data.test_radio IS '单选框';
COMMENT ON COLUMN test_data.test_checkbox IS '复选框';
COMMENT ON COLUMN test_data.test_date IS '日期选择';
COMMENT ON COLUMN test_data.test_datetime IS '日期时间';
COMMENT ON COLUMN test_data.test_user_code IS '用户选择';
COMMENT ON COLUMN test_data.test_office_code IS '机构选择';
COMMENT ON COLUMN test_data.test_area_code IS '区域选择';
COMMENT ON COLUMN test_data.test_area_name IS '区域名称';
COMMENT ON COLUMN test_data.status IS '状态（0正常 1删除 2停用）';
COMMENT ON COLUMN test_data.create_by IS '创建者';
COMMENT ON COLUMN test_data.create_date IS '创建时间';
COMMENT ON COLUMN test_data.update_by IS '更新者';
COMMENT ON COLUMN test_data.update_date IS '更新时间';
COMMENT ON COLUMN test_data.remarks IS '备注信息';
COMMENT ON TABLE test_data_child IS '测试数据子表';
COMMENT ON COLUMN test_data_child.id IS '编号';
COMMENT ON COLUMN test_data_child.test_sort IS '排序号';
COMMENT ON COLUMN test_data_child.test_data_id IS '父表主键';
COMMENT ON COLUMN test_data_child.test_input IS '单行文本';
COMMENT ON COLUMN test_data_child.test_textarea IS '多行文本';
COMMENT ON COLUMN test_data_child.test_select IS '下拉框';
COMMENT ON COLUMN test_data_child.test_select_multiple IS '下拉多选';
COMMENT ON COLUMN test_data_child.test_radio IS '单选框';
COMMENT ON COLUMN test_data_child.test_checkbox IS '复选框';
COMMENT ON COLUMN test_data_child.test_date IS '日期选择';
COMMENT ON COLUMN test_data_child.test_datetime IS '日期时间';
COMMENT ON COLUMN test_data_child.test_user_code IS '用户选择';
COMMENT ON COLUMN test_data_child.test_office_code IS '机构选择';
COMMENT ON COLUMN test_data_child.test_area_code IS '区域选择';
COMMENT ON COLUMN test_data_child.test_area_name IS '区域名称';
COMMENT ON TABLE test_tree IS '测试树表';
COMMENT ON COLUMN test_tree.tree_code IS '节点编码';
COMMENT ON COLUMN test_tree.parent_code IS '父级编号';
COMMENT ON COLUMN test_tree.parent_codes IS '所有父级编号';
COMMENT ON COLUMN test_tree.tree_sort IS '排序号（升序）';
COMMENT ON COLUMN test_tree.tree_sorts IS '所有排序号';
COMMENT ON COLUMN test_tree.tree_leaf IS '是否最末级';
COMMENT ON COLUMN test_tree.tree_level IS '层次级别';
COMMENT ON COLUMN test_tree.tree_names IS '全节点名';
COMMENT ON COLUMN test_tree.tree_name IS '节点名称';
COMMENT ON COLUMN test_tree.status IS '状态（0正常 1删除 2停用）';
COMMENT ON COLUMN test_tree.create_by IS '创建者';
COMMENT ON COLUMN test_tree.create_date IS '创建时间';
COMMENT ON COLUMN test_tree.update_by IS '更新者';
COMMENT ON COLUMN test_tree.update_date IS '更新时间';
COMMENT ON COLUMN test_tree.remarks IS '备注信息';
COMMENT ON TABLE TEST_UPPER IS '大写表';
COMMENT ON COLUMN TEST_UPPER.ID IS '主键';
COMMENT ON COLUMN TEST_UPPER.NAME IS '名称';



