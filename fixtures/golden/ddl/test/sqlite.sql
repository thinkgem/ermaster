
/* Drop Indexes */

DROP INDEX [idx_test_tree_code];



/* Drop Views */

DROP VIEW [v_test_tree];



/* Drop Tables */

DROP TABLE [test_data_child];
DROP TABLE [test_data];
DROP TABLE [test_tree];
DROP TABLE [TEST_UPPER];




/* Create Tables */

-- 测试数据
CREATE TABLE [test_data]
(
	-- 编号
	[id] text NOT NULL,
	-- 单行文本
	[test_input] text,
	-- 多行文本
	[test_textarea] text,
	-- 下拉框
	[test_select] text,
	-- 下拉多选
	[test_select_multiple] text,
	-- 单选框
	[test_radio] text,
	-- 复选框
	[test_checkbox] text,
	-- 日期选择
	[test_date] none,
	-- 日期时间
	[test_datetime] none,
	-- 用户选择
	[test_user_code] text,
	-- 机构选择
	[test_office_code] text,
	-- 区域选择
	[test_area_code] text,
	-- 区域名称
	[test_area_name] text,
	-- 状态（0正常 1删除 2停用）
	[status] text DEFAULT '0' NOT NULL,
	-- 创建者
	[create_by] text NOT NULL,
	-- 创建时间
	[create_date] none NOT NULL,
	-- 更新者
	[update_by] text NOT NULL,
	-- 更新时间
	[update_date] none NOT NULL,
	-- 备注信息
	[remarks] text,
	PRIMARY KEY ([id])
);


-- 测试数据子表
CREATE TABLE [test_data_child]
(
	-- 编号
	[id] text NOT NULL,
	-- 排序号
	[test_sort] integer PRIMARY KEY AUTOINCREMENT,
	-- 父表主键
	[test_data_id] text NOT NULL,
	-- 单行文本
	[test_input] text,
	-- 多行文本
	[test_textarea] text,
	-- 下拉框
	[test_select] text,
	-- 下拉多选
	[test_select_multiple] text,
	-- 单选框
	[test_radio] text,
	-- 复选框
	[test_checkbox] text,
	-- 日期选择
	[test_date] none,
	-- 日期时间
	[test_datetime] none,
	-- 用户选择
	[test_user_code] text,
	-- 机构选择
	[test_office_code] text,
	-- 区域选择
	[test_area_code] text,
	-- 区域名称
	[test_area_name] text,
	FOREIGN KEY ([test_data_id])
	REFERENCES [test_data] ([id])
);


-- 测试树表
CREATE TABLE [test_tree]
(
	-- 节点编码
	[tree_code] text NOT NULL,
	-- 父级编号
	[parent_code] text NOT NULL,
	-- 所有父级编号
	[parent_codes] text NOT NULL,
	-- 排序号（升序）
	[tree_sort] numeric NOT NULL,
	-- 所有排序号
	[tree_sorts] text NOT NULL,
	-- 是否最末级
	[tree_leaf] text NOT NULL,
	-- 层次级别
	[tree_level] numeric NOT NULL,
	-- 全节点名
	[tree_names] text NOT NULL,
	-- 节点名称
	[tree_name] text NOT NULL,
	-- 状态（0正常 1删除 2停用）
	[status] text DEFAULT '0' NOT NULL,
	-- 创建者
	[create_by] text NOT NULL,
	-- 创建时间
	[create_date] none NOT NULL,
	-- 更新者
	[update_by] text NOT NULL,
	-- 更新时间
	[update_date] none NOT NULL,
	-- 备注信息
	[remarks] text,
	PRIMARY KEY ([tree_code])
);


-- 大写表
CREATE TABLE [TEST_UPPER]
(
	-- 主键
	[ID] text NOT NULL,
	-- 名称
	[NAME] text NOT NULL,
	PRIMARY KEY ([ID])
);



/* Create Views */

-- 视图说明
CREATE VIEW [v_test_tree] AS [SELECT ID, NAME FROM TEST_TREE;];



/* Create Indexes */

-- 索引说明
CREATE UNIQUE INDEX [idx_test_tree_code] ON [test_tree] ([tree_code]);



